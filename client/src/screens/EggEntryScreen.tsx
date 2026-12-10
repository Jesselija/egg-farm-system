import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { TopBar } from '../components/AppShell';
import {
  ChipGroup,
  ConfirmSheet,
  DateChoice,
  NoteField,
  Segmented,
  SummaryLine,
  longDate,
  useDateInRange,
  useEntryBasics,
  vibrate,
} from '../components/entry';
import { Icon } from '../components/Icon';
import { Keypad, keyClasses } from '../components/Keypad';
import { BigButton, Card, EmptyState, ErrorText, Skeleton } from '../components/ui';
import { db } from '../db/db';
import type { Session } from '../db/types';
import { t } from '../i18n';
import { sessionForNow } from '../lib/dates';
import { formatEggs, formatTime, formatTrays } from '../lib/format';
import { typeCount } from '../lib/keys';
import { showToast } from '../lib/toast';
import { queueCreate } from '../sync/outbox';

/** Same limit as the server: far above a real collection, catches typing mistakes. */
const MAX_EGGS_PER_SESSION = 100_000;
const MAX_DIGITS = 6;

type Field = 'trays' | 'loose' | 'damaged' | 'damagedTrays' | 'damagedLoose';

const emptyValues: Record<Field, string> = {
  trays: '',
  loose: '',
  damaged: '',
  damagedTrays: '',
  damagedLoose: '',
};

function toNumber(value: string): number {
  return value === '' ? 0 : Number(value);
}

/** A tap-to-select box that shows what has been typed on the pad. */
function CountBox({
  value,
  unit,
  active,
  onSelect,
  label,
}: {
  value: string;
  unit: string;
  active: boolean;
  onSelect: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={`${label}: ${value || '0'} ${unit}`}
      onClick={onSelect}
      className={`flex min-h-16 flex-1 flex-col items-start justify-center rounded-xl border px-3 py-1.5 text-left ${
        active ? 'border-green-700 bg-green-100 ring-1 ring-green-700' : 'border-slate-300 bg-white'
      }`}
    >
      <span className={`tabular text-3xl font-bold ${value ? 'text-slate-900' : 'text-slate-500'}`}>
        {value || '0'}
        {active && <span className="ml-0.5 animate-pulse text-green-700">▮</span>}
      </span>
      <span className="text-sm text-slate-600">{unit}</span>
    </button>
  );
}

/** S-08 Egg entry: trays and loose eggs on the number pad, then confirm (S-09). */
export function EggEntryScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user, farm, flocks, today, isManager } = useEntryBasics();
  const eggsPerTray = farm?.eggsPerTray ?? 30;
  const maxLoose = eggsPerTray - 1;

  const laying = flocks?.filter((flock) => flock.stage === 'LAYING') ?? [];
  const [chosenFlockId, setChosenFlockId] = useState<string | null>(null);
  const flock = laying.find((f) => f.id === chosenFlockId) ?? laying[0];
  const requested = params.get('session');
  const [session, setSession] = useState<Session>(
    requested === 'MORNING' || requested === 'EVENING' ? requested : sessionForNow(),
  );
  const [date, setDate] = useState(today);
  useDateInRange(date, setDate, today, flock?.placementDate);

  const [values, setValues] = useState(emptyValues);
  const [active, setActive] = useState<Field>('trays');
  const [damagedAsTrays, setDamagedAsTrays] = useState(false);
  const [looseWarning, setLooseWarning] = useState(false);
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  // Is this collection already on the phone (entered here or synced from another phone)?
  const existing = useLiveQuery(async () => {
    if (!flock) return undefined;
    const row = await db.eggCollections
      .where('[flockId+collectionDate+session]')
      .equals([flock.id, date, session])
      .first();
    if (!row || row.deletedAt) return null;
    const author =
      row.createdBy === user.id ? user.fullName : (await db.users.get(row.createdBy))?.fullName;
    return { row, author: author ?? '' };
  }, [flock?.id, date, session, user.id, user.fullName]);

  if (!flocks || !farm) {
    return (
      <>
        <TopBar title={t('eggs.title')} back />
        <main className="px-4 py-5">
          <Skeleton />
        </main>
      </>
    );
  }
  if (!flock) {
    return (
      <>
        <TopBar title={t('eggs.title')} back />
        <main className="px-4 py-5">
          <EmptyState icon="egg" text={t('home.noLayingFlock')} />
        </main>
      </>
    );
  }

  const order: Field[] = damagedAsTrays
    ? ['trays', 'loose', 'damagedTrays', 'damagedLoose']
    : ['trays', 'loose', 'damaged'];
  const healthyEggs = toNumber(values.trays) * eggsPerTray + toNumber(values.loose);
  const damagedEggs = damagedAsTrays
    ? toNumber(values.damagedTrays) * eggsPerTray + toNumber(values.damagedLoose)
    : toNumber(values.damaged);
  const tooMany = healthyEggs > MAX_EGGS_PER_SESSION || damagedEggs > MAX_EGGS_PER_SESSION;
  const moreThanBirds = healthyEggs + damagedEggs > flock.liveCount;

  function press(digit: string) {
    const next = typeCount(values[active], digit, MAX_DIGITS);
    if ((active === 'loose' || active === 'damagedLoose') && Number(next) > maxLoose) {
      setLooseWarning(true);
      return;
    }
    setLooseWarning(false);
    setValues({ ...values, [active]: next });
  }

  function remove() {
    setLooseWarning(false);
    setValues({ ...values, [active]: values[active].slice(0, -1) });
  }

  function next() {
    const index = order.indexOf(active);
    setLooseWarning(false);
    setActive(order[Math.min(index + 1, order.length - 1)]!);
  }

  function toggleDamagedMode() {
    const asTrays = !damagedAsTrays;
    setDamagedAsTrays(asTrays);
    setValues({ ...values, damaged: '', damagedTrays: '', damagedLoose: '' });
    setActive(asTrays ? 'damagedTrays' : 'damaged');
  }

  async function save() {
    if (!flock) return;
    setBusy(true);
    try {
      await queueCreate(
        'egg_collections',
        {
          id: crypto.randomUUID(),
          flockId: flock.id,
          collectionDate: date,
          session,
          healthyEggs,
          damagedEggs,
          notes: note.trim() || null,
        },
        user.id,
      );
      vibrate();
      showToast(t('eggs.saved', { session: t(`session.${session}`) }));
      navigate('/', { replace: true });
    } finally {
      setBusy(false);
    }
  }

  const sessionLabel = t(`session.${session}`);

  return (
    <>
      <TopBar title={t('eggs.title')} back />
      <main className="flex flex-col gap-4 px-4 py-4">
        {laying.length > 1 && (
          <ChipGroup
            label={t('entry.flock')}
            options={laying.map((f) => ({ value: f.id, label: f.code }))}
            value={flock.id}
            onChange={(id) => id && setChosenFlockId(id)}
          />
        )}

        <div className="flex gap-2">
          <Segmented
            label={t('eggs.session')}
            options={[
              { value: 'MORNING', label: t('session.MORNING') },
              { value: 'EVENING', label: t('session.EVENING') },
            ]}
            value={session}
            onChange={setSession}
          />
          <div className="w-36">
            <DateChoice
              compact
              value={date}
              onChange={setDate}
              today={today}
              minDate={flock.placementDate}
              allowPick={isManager}
            />
          </div>
        </div>

        {existing ? (
          <Card className="flex items-start gap-2 border-amber-200 bg-amber-100 text-amber-900">
            <Icon name="info" className="mt-0.5" />
            <p className="text-base">
              {t('eggs.already', {
                session: sessionLabel,
                name: existing.author || t(`role.${user.role}`),
                time: formatTime(existing.row.createdAt),
              })}{' '}
              {!isManager && t('eggs.alreadyWorker')}
            </p>
          </Card>
        ) : (
          <>
            <Card className="space-y-4">
              <section aria-label={t('eggs.healthy')}>
                <p className="mb-2 flex items-center gap-1.5 text-sm font-bold tracking-wide text-green-800">
                  <Icon name="check" className="h-5 w-5" />
                  {t('eggs.healthy').toUpperCase()}
                </p>
                <div className="flex gap-2">
                  <CountBox
                    label={t('eggs.healthy')}
                    value={values.trays}
                    unit={t('eggs.trays')}
                    active={active === 'trays'}
                    onSelect={() => setActive('trays')}
                  />
                  <CountBox
                    label={t('eggs.healthy')}
                    value={values.loose}
                    unit={t('eggs.loose')}
                    active={active === 'loose'}
                    onSelect={() => setActive('loose')}
                  />
                </div>
                <p className="tabular mt-2 text-base font-semibold text-slate-700">
                  {t('eggs.total', { eggs: formatEggs(healthyEggs) })}
                </p>
              </section>

              <section aria-label={t('eggs.damaged')} className="border-t border-slate-200 pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-sm font-bold tracking-wide text-red-700">
                    <Icon name="cross" className="h-5 w-5" />
                    {t('eggs.damaged').toUpperCase()}
                  </p>
                  <button
                    type="button"
                    onClick={toggleDamagedMode}
                    className="-mr-2 min-h-12 px-2 text-sm font-semibold text-green-700 underline"
                  >
                    {damagedAsTrays ? t('eggs.asEggs') : t('eggs.asTrays')}
                  </button>
                </div>
                {damagedAsTrays ? (
                  <div className="flex gap-2">
                    <CountBox
                      label={t('eggs.damaged')}
                      value={values.damagedTrays}
                      unit={t('eggs.trays')}
                      active={active === 'damagedTrays'}
                      onSelect={() => setActive('damagedTrays')}
                    />
                    <CountBox
                      label={t('eggs.damaged')}
                      value={values.damagedLoose}
                      unit={t('eggs.loose')}
                      active={active === 'damagedLoose'}
                      onSelect={() => setActive('damagedLoose')}
                    />
                  </div>
                ) : (
                  <div className="flex">
                    <CountBox
                      label={t('eggs.damaged')}
                      value={values.damaged}
                      unit={t('eggs.eggsUnit')}
                      active={active === 'damaged'}
                      onSelect={() => setActive('damaged')}
                    />
                  </div>
                )}
              </section>
            </Card>

            <div aria-live="polite">
              {looseWarning && <ErrorText>{t('eggs.maxLoose', { max: maxLoose })}</ErrorText>}
              {tooMany && <ErrorText>{t('eggs.tooMany', { max: MAX_EGGS_PER_SESSION })}</ErrorText>}
              {!tooMany && moreThanBirds && (
                <p className="flex items-start gap-1.5 text-base text-amber-900">
                  <Icon name="alert" className="mt-0.5" />
                  {t('eggs.moreThanBirds', { birds: flock.liveCount })}
                </p>
              )}
            </div>

            <Keypad
              onDigit={press}
              onDelete={remove}
              onNext={next}
              disabled={confirming}
              extraKeyRight
              extraKey={
                <button
                  type="button"
                  onClick={next}
                  disabled={active === order[order.length - 1]}
                  className={`${keyClasses.replace('bg-white', 'bg-green-100')} flex-1 gap-1 text-lg text-green-800`}
                >
                  {t('eggs.next')}
                  <Icon name="chevron" />
                </button>
              }
            />

            <NoteField value={note} onChange={setNote} />

            <BigButton icon="check" disabled={tooMany} onClick={() => setConfirming(true)}>
              {t('entry.save')}
            </BigButton>
          </>
        )}
      </main>

      <ConfirmSheet
        open={confirming}
        title={t('eggs.confirmTitle')}
        onBack={() => setConfirming(false)}
        onConfirm={() => void save()}
        busy={busy}
        showFinalWarning={!isManager}
      >
        <p className="font-semibold">
          {flock.code} · {sessionLabel}
        </p>
        <p className="text-slate-600">{longDate(date, today)}</p>
        <SummaryLine
          label={`✔ ${t('eggs.healthy')}`}
          value={
            <>
              {formatTrays(healthyEggs, eggsPerTray)}
              <span className="block text-base font-normal text-slate-600">
                ({formatEggs(healthyEggs)})
              </span>
            </>
          }
        />
        <SummaryLine label={`✖ ${t('eggs.damaged')}`} value={formatEggs(damagedEggs)} />
      </ConfirmSheet>
    </>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router';
import { TopBar } from '../components/AppShell';
import {
  BottomSheet,
  ChipGroup,
  ConfirmSheet,
  DateChoice,
  NoteField,
  SectionLabel,
  Segmented,
  Stepper,
  longDate,
  useDateInRange,
  useEntryBasics,
  vibrate,
} from '../components/entry';
import { Keypad } from '../components/Keypad';
import { BigButton, EmptyState, ErrorText, Skeleton } from '../components/ui';
import type { MortalityCause, MortalityType } from '../db/types';
import { t } from '../i18n';
import { formatBirds } from '../lib/format';
import { typeCount } from '../lib/keys';
import { showToast } from '../lib/toast';
import { queueCreate } from '../sync/outbox';

const CAUSES: MortalityCause[] = ['DISEASE', 'HEAT', 'PREDATOR', 'INJURY', 'UNKNOWN', 'OTHER'];

/** S-10 Mortality entry: flock, date, how many, died or culled, cause. */
export function MortalityEntryScreen() {
  const navigate = useNavigate();
  const { user, flocks, today, isManager } = useEntryBasics();
  const active = flocks?.filter((flock) => flock.stage !== 'CLOSED') ?? [];
  const [chosenFlockId, setChosenFlockId] = useState<string | null>(null);
  const flock = active.find((f) => f.id === chosenFlockId) ?? active[0];
  const [date, setDate] = useState(today);
  useDateInRange(date, setDate, today, flock?.placementDate);

  const [count, setCount] = useState(1);
  const [padOpen, setPadOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [type, setType] = useState<MortalityType>('DEATH');
  const [cause, setCause] = useState<MortalityCause | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!flocks) {
    return (
      <>
        <TopBar title={t('deaths.title')} back />
        <main className="px-4 py-5">
          <Skeleton />
        </main>
      </>
    );
  }
  if (!flock) {
    return (
      <>
        <TopBar title={t('deaths.title')} back />
        <main className="px-4 py-5">
          <EmptyState icon="flocks" text={t('entry.noFlock')} />
        </main>
      </>
    );
  }

  const live = flock.liveCount;

  function check(): boolean {
    const found = {
      count:
        count < 1
          ? t('deaths.atLeastOne')
          : count > live
            ? t('deaths.tooMany', { birds: live })
            : null,
      cause: cause ? null : t('validation.required'),
      note: cause === 'OTHER' && !note.trim() ? t('deaths.noteRequired') : null,
    };
    setErrors(found);
    return !Object.values(found).some(Boolean);
  }

  function openPad() {
    setTyped('');
    setPadOpen(true);
  }

  function closePad() {
    if (typed) setCount(Number(typed));
    setPadOpen(false);
  }

  async function save() {
    if (!flock || !cause) return;
    setBusy(true);
    try {
      await queueCreate(
        'mortality_logs',
        {
          id: crypto.randomUUID(),
          flockId: flock.id,
          logDate: date,
          count,
          type,
          cause,
          notes: note.trim() || null,
        },
        user.id,
      );
      vibrate();
      showToast(t('deaths.saved'));
      navigate('/', { replace: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TopBar title={t('deaths.title')} back />
      <main className="flex flex-col gap-5 px-4 py-4">
        <ChipGroup
          label={t('entry.flock')}
          options={active.map((f) => ({ value: f.id, label: f.code }))}
          value={flock.id}
          onChange={(id) => id && setChosenFlockId(id)}
        />
        <DateChoice
          value={date}
          onChange={setDate}
          today={today}
          minDate={flock.placementDate}
          allowPick={isManager}
        />

        <div>
          <SectionLabel>{t('deaths.howMany')}</SectionLabel>
          <Stepper
            value={count}
            onChange={setCount}
            min={1}
            max={Math.max(1, live)}
            onTapNumber={openPad}
          />
          <p className="tabular mt-2 text-base text-slate-600">
            {t('deaths.alive', { birds: live })}
          </p>
          <ErrorText>{errors.count}</ErrorText>
        </div>

        <div>
          <SectionLabel>{t('deaths.type')}</SectionLabel>
          <div className="flex">
            <Segmented
              label={t('deaths.type')}
              options={[
                { value: 'DEATH', label: t('deaths.DEATH') },
                { value: 'CULL', label: t('deaths.CULL') },
              ]}
              value={type}
              onChange={setType}
            />
          </div>
        </div>

        <ChipGroup
          label={t('deaths.cause')}
          options={CAUSES.map((value) => ({ value, label: t(`cause.${value}`) }))}
          value={cause}
          onChange={(value) => setCause(value)}
          error={errors.cause}
        />

        <NoteField value={note} onChange={setNote} open={cause === 'OTHER'} error={errors.note} />

        <BigButton icon="check" onClick={() => check() && setConfirming(true)}>
          {t('entry.save')}
        </BigButton>
      </main>

      <BottomSheet open={padOpen} onClose={closePad} title={t('deaths.howMany')}>
        <p className="tabular mb-4 text-center text-4xl font-bold">{typed || count}</p>
        <Keypad
          onDigit={(digit) => setTyped(typeCount(typed, digit, 7))}
          onDelete={() => setTyped(typed.slice(0, -1))}
          onNext={closePad}
        />
        <BigButton className="mt-4" icon="check" onClick={closePad}>
          {t('deaths.done')}
        </BigButton>
      </BottomSheet>

      <ConfirmSheet
        open={confirming}
        title={t('deaths.confirmTitle')}
        onBack={() => setConfirming(false)}
        onConfirm={() => void save()}
        busy={busy}
        showFinalWarning={!isManager}
      >
        <p className="font-semibold">
          {t(`deaths.summary${type}`, {
            birds: formatBirds(count),
            cause: cause ? t(`cause.${cause}`) : '',
            flock: flock.code,
          })}
        </p>
        <p className="text-slate-600">{longDate(date, today)}</p>
        <p className="tabular">{t('deaths.aliveAfter', { birds: live - count })}</p>
        {note.trim() && <p className="text-base text-slate-700">“{note.trim()}”</p>}
      </ConfirmSheet>
    </>
  );
}

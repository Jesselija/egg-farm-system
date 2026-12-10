import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { TopBar } from '../components/AppShell';
import {
  ChipGroup,
  ConfirmSheet,
  DateChoice,
  NoteField,
  SectionLabel,
  longDate,
  useDateInRange,
  useEntryBasics,
  vibrate,
} from '../components/entry';
import { Keypad, keyClasses } from '../components/Keypad';
import { BigButton, EmptyState, ErrorText, Skeleton } from '../components/ui';
import { db } from '../db/db';
import { t } from '../i18n';
import { typeKg } from '../lib/keys';
import { formatNumber } from '../lib/format';
import { showToast } from '../lib/toast';
import { queueCreate } from '../sync/outbox';

/** Same limit as the server. */
const MAX_KG = 100_000;
const BAG_SIZES = [25, 50];

/** S-12 Feed entry (only when feed tracking is on): flock, feed type, kilograms. */
export function FeedEntryScreen() {
  const navigate = useNavigate();
  const { user, farm, flocks, today, isManager } = useEntryBasics();
  const feedTypes = useLiveQuery(
    async () => (await db.feedTypes.toArray()).filter((type) => type.isActive && !type.deletedAt),
    [],
  );
  const active = flocks?.filter((flock) => flock.stage !== 'CLOSED') ?? [];
  const [chosenFlockId, setChosenFlockId] = useState<string | null>(null);
  const flock = active.find((f) => f.id === chosenFlockId) ?? active[0];
  const [date, setDate] = useState(today);
  useDateInRange(date, setDate, today, flock?.placementDate);

  const [feedTypeId, setFeedTypeId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const body = (content: ReactNode) => (
    <>
      <TopBar title={t('feed.title')} back />
      <main className="px-4 py-5">{content}</main>
    </>
  );
  if (!flocks || !farm || !feedTypes) return body(<Skeleton />);
  if (!farm.feedTrackingEnabled) return body(<EmptyState icon="info" text={t('feed.off')} />);
  if (!flock) return body(<EmptyState icon="flocks" text={t('entry.noFlock')} />);
  if (feedTypes.length === 0) return body(<EmptyState icon="info" text={t('feed.noTypes')} />);

  const chosenType = feedTypes.find((type) => type.id === feedTypeId) ?? null;
  const kg = amount === '' ? 0 : Number(amount);

  function check(): boolean {
    const found = {
      feedType: chosenType ? null : t('validation.required'),
      amount: kg <= 0 ? t('feed.tooSmall') : kg > MAX_KG ? t('feed.tooBig') : null,
    };
    setErrors(found);
    return !Object.values(found).some(Boolean);
  }

  function addBag(size: number) {
    const total = Math.round((kg + size) * 10) / 10;
    if (total <= MAX_KG) setAmount(String(total));
  }

  async function save() {
    if (!flock || !chosenType) return;
    setBusy(true);
    try {
      await queueCreate(
        'feed_logs',
        {
          id: crypto.randomUUID(),
          flockId: flock.id,
          feedTypeId: chosenType.id,
          logDate: date,
          quantityKg: kg,
          notes: note.trim() || null,
        },
        user.id,
      );
      vibrate();
      showToast(t('feed.saved'));
      navigate('/', { replace: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TopBar title={t('feed.title')} back />
      <main className="flex flex-col gap-5 px-4 py-4">
        <ChipGroup
          label={t('entry.flock')}
          options={active.map((f) => ({ value: f.id, label: f.code }))}
          value={flock.id}
          onChange={(id) => id && setChosenFlockId(id)}
        />
        <ChipGroup
          label={t('feed.type')}
          options={feedTypes.map((type) => ({ value: type.id, label: type.name }))}
          value={feedTypeId}
          onChange={setFeedTypeId}
          error={errors.feedType}
        />
        <DateChoice
          value={date}
          onChange={setDate}
          today={today}
          minDate={flock.placementDate}
          allowPick={isManager}
        />

        <div>
          <SectionLabel>{t('feed.amount')}</SectionLabel>
          <p
            className={`tabular rounded-xl border border-green-700 bg-green-100 ring-1 ring-green-700 px-4 py-3 text-3xl font-bold ${
              amount ? 'text-slate-900' : 'text-slate-500'
            }`}
          >
            {amount ? `${amount} kg` : '0 kg'}
          </p>
          <div className="mt-2 flex gap-2">
            {BAG_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => addBag(size)}
                className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white text-base font-semibold text-green-900 active:bg-green-50"
              >
                {t('feed.addBag', { kg: formatNumber(size) })}
              </button>
            ))}
          </div>
          <ErrorText>{errors.amount}</ErrorText>
        </div>

        <Keypad
          onDigit={(digit) => setAmount(typeKg(amount, digit))}
          onDelete={() => setAmount(amount.slice(0, -1))}
          onDecimal={() => setAmount(typeKg(amount, '.'))}
          extraKey={
            <button
              type="button"
              aria-label={t('feed.decimal')}
              onClick={() => setAmount(typeKg(amount, '.'))}
              className={`${keyClasses} flex-1`}
            >
              .
            </button>
          }
        />

        <NoteField value={note} onChange={setNote} />

        <BigButton icon="check" onClick={() => check() && setConfirming(true)}>
          {t('entry.save')}
        </BigButton>
      </main>

      <ConfirmSheet
        open={confirming}
        title={t('feed.confirmTitle')}
        onBack={() => setConfirming(false)}
        onConfirm={() => void save()}
        busy={busy}
        showFinalWarning={!isManager}
      >
        <p className="font-semibold">
          {chosenType?.name} · {flock.code}
        </p>
        <p className="text-slate-600">{longDate(date, today)}</p>
        <p className="tabular text-2xl font-bold">{t('common.kg', { value: kg })}</p>
      </ConfirmSheet>
    </>
  );
}

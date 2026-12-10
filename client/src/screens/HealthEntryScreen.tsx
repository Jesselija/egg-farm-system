import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { TopBar } from '../components/AppShell';
import {
  ChipGroup,
  ConfirmSheet,
  DateChoice,
  NoteField,
  SectionLabel,
  SummaryLine,
  longDate,
  useDateInRange,
  useEntryBasics,
  vibrate,
} from '../components/entry';
import { BigButton, EmptyState, ErrorText, Skeleton, TextField } from '../components/ui';
import { db } from '../db/db';
import type { HealthMethod, HealthType } from '../db/types';
import { t } from '../i18n';
import { formatLongDate } from '../lib/format';
import { showToast } from '../lib/toast';
import { queueCreate } from '../sync/outbox';

const TYPES: HealthType[] = ['VACCINATION', 'TREATMENT', 'OBSERVATION', 'VET_VISIT'];
const METHODS: HealthMethod[] = [
  'DRINKING_WATER',
  'INJECTION',
  'EYE_DROP',
  'SPRAY',
  'FEED',
  'OTHER',
];
const QUICK_NOTES = ['notEating', 'coughing', 'diarrhoea', 'weak', 'lowWater'] as const;

/** Types that are about a product given to the birds (server rule: product required). */
const needsProduct = (type: HealthType) => type === 'VACCINATION' || type === 'TREATMENT';

/**
 * S-11 Health entry. Workers see "Report a problem": what they noticed, saved as an
 * observation for the manager. Owners and managers record vaccinations, treatments,
 * observations and vet visits, with an optional "no egg sales until" date.
 */
export function HealthEntryScreen() {
  const navigate = useNavigate();
  const productListId = useId();
  const { user, flocks, today, isManager } = useEntryBasics();
  const active = flocks?.filter((flock) => flock.stage !== 'CLOSED') ?? [];
  const [chosenFlockId, setChosenFlockId] = useState<string | null>(null);
  const flock = active.find((f) => f.id === chosenFlockId) ?? active[0];
  const [date, setDate] = useState(today);
  useDateInRange(date, setDate, today, flock?.placementDate);

  const [type, setType] = useState<HealthType>(isManager ? 'VACCINATION' : 'OBSERVATION');
  const [product, setProduct] = useState('');
  const [dose, setDose] = useState('');
  const [method, setMethod] = useState<HealthMethod | null>(null);
  const [withdrawalUntil, setWithdrawalUntil] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  // Product names used before, offered as suggestions while typing.
  const pastProducts =
    useLiveQuery(async () => {
      const logs = await db.healthLogs.toArray();
      return [...new Set(logs.map((log) => log.product).filter((p): p is string => !!p))].sort();
    }, []) ?? [];

  const title = isManager ? t('health.title') : t('health.problemTitle');

  if (!flocks) {
    return (
      <>
        <TopBar title={title} back />
        <main className="px-4 py-5">
          <Skeleton />
        </main>
      </>
    );
  }
  if (!flock) {
    return (
      <>
        <TopBar title={title} back />
        <main className="px-4 py-5">
          <EmptyState icon="flocks" text={t('entry.noFlock')} />
        </main>
      </>
    );
  }

  const observation = type === 'OBSERVATION';
  const showProduct = !observation;

  function addQuickNote(key: (typeof QUICK_NOTES)[number]) {
    const words = t(`health.quick.${key}`);
    setNotes((current) => (current.trim() ? `${current.trim()}, ${words.toLowerCase()}` : words));
  }

  function check(): boolean {
    const found = {
      product: needsProduct(type) && !product.trim() ? t('health.productRequired') : null,
      notes: observation && !notes.trim() ? t('health.notesRequired') : null,
      withdrawal:
        !observation && withdrawalUntil && withdrawalUntil < date
          ? t('health.withdrawalBefore')
          : null,
    };
    setErrors(found);
    return !Object.values(found).some(Boolean);
  }

  async function save() {
    if (!flock) return;
    setBusy(true);
    try {
      await queueCreate(
        'health_logs',
        {
          id: crypto.randomUUID(),
          flockId: flock.id,
          logDate: date,
          type,
          product: showProduct ? product.trim() || null : null,
          dose: showProduct ? dose.trim() || null : null,
          method: showProduct ? method : null,
          withdrawalUntil: !observation && withdrawalUntil ? withdrawalUntil : null,
          notes: notes.trim() || null,
        },
        user.id,
      );
      vibrate();
      showToast(isManager ? t('health.saved') : t('health.problemSaved'));
      navigate('/', { replace: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TopBar title={title} back />
      <main className="flex flex-col gap-5 px-4 py-4">
        {isManager && (
          <ChipGroup
            label={t('health.type')}
            options={TYPES.map((value) => ({ value, label: t(`healthType.${value}`) }))}
            value={type}
            onChange={(value) => value && setType(value)}
          />
        )}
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

        {showProduct && (
          <>
            <div>
              <TextField
                label={needsProduct(type) ? t('health.product') : t('health.productOptional')}
                hint={t('health.productHint')}
                value={product}
                onChange={setProduct}
                error={errors.product}
                maxLength={120}
                list={productListId}
              />
              <datalist id={productListId}>
                {pastProducts.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
            <TextField label={t('health.dose')} value={dose} onChange={setDose} maxLength={60} />
            <ChipGroup
              label={t('health.method')}
              options={METHODS.map((value) => ({ value, label: t(`method.${value}`) }))}
              value={method}
              onChange={setMethod}
              allowNone
            />
            <div>
              <label
                htmlFor={`${productListId}-wd`}
                className="mb-1 block text-base font-semibold text-slate-700"
              >
                {t('health.withdrawal')}
              </label>
              <p className="mb-2 text-sm text-slate-600">{t('health.withdrawalHint')}</p>
              <input
                id={`${productListId}-wd`}
                type="date"
                min={date}
                value={withdrawalUntil}
                onChange={(event) => setWithdrawalUntil(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
              />
              <ErrorText>{errors.withdrawal}</ErrorText>
            </div>
          </>
        )}

        {observation && (
          <div>
            <SectionLabel>{t('health.whatSeen')}</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {QUICK_NOTES.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => addQuickNote(key)}
                  className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-green-900 active:bg-green-50"
                >
                  + {t(`health.quick.${key}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        <NoteField
          value={notes}
          onChange={setNotes}
          label={observation ? t('health.notes') : t('health.notesOptional')}
          open={observation}
          maxLength={1000}
          rows={observation ? 4 : 2}
          error={errors.notes}
        />

        <BigButton icon="check" onClick={() => check() && setConfirming(true)}>
          {t('entry.save')}
        </BigButton>
      </main>

      <ConfirmSheet
        open={confirming}
        title={t('health.confirmTitle')}
        onBack={() => setConfirming(false)}
        onConfirm={() => void save()}
        busy={busy}
        showFinalWarning={!isManager}
      >
        <p className="font-semibold">
          {t(`healthType.${type}`)} · {flock.code}
        </p>
        <p className="text-slate-600">{longDate(date, today)}</p>
        {showProduct && product.trim() && (
          <SummaryLine label={t('health.product')} value={product.trim()} />
        )}
        {!observation && withdrawalUntil && (
          <SummaryLine label={t('health.withdrawal')} value={formatLongDate(withdrawalUntil)} />
        )}
        {notes.trim() && <p className="text-base text-slate-700">“{notes.trim()}”</p>}
      </ConfirmSheet>
    </>
  );
}

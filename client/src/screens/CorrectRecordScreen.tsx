import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { ChipGroup, SectionLabel, Segmented } from '../components/entry';
import { ManagerOnly, ReasonField } from '../components/manage';
import { BigButton, EmptyState, ErrorText, Skeleton, TextField } from '../components/ui';
import { useFlocks, type FlockView } from '../data/flocks';
import { reasonOk } from '../data/manage';
import { isEntity, recordDate, useRecord, type AnyRecord } from '../data/records';
import { db } from '../db/db';
import type {
  FeedType,
  HealthMethod,
  HealthType,
  MortalityCause,
  MortalityType,
  Session,
  SyncEntity,
} from '../db/types';
import { t } from '../i18n';
import { todayInFarmTz } from '../lib/dates';
import { formatLongDate, formatTime } from '../lib/format';
import { showToast } from '../lib/toast';
import { queueUpdate } from '../sync/outbox';

const MAX_EGGS = 100_000;
const CAUSES: MortalityCause[] = ['DISEASE', 'HEAT', 'PREDATOR', 'INJURY', 'UNKNOWN', 'OTHER'];
const HEALTH_TYPES: HealthType[] = ['VACCINATION', 'TREATMENT', 'OBSERVATION', 'VET_VISIT'];
const METHODS: HealthMethod[] = [
  'DRINKING_WATER',
  'INJECTION',
  'EYE_DROP',
  'SPRAY',
  'FEED',
  'OTHER',
];

const wholeNumber = (value: string) => /^\d+$/.test(value);

/** S-18 Correct a record (owner, manager). Works offline: the change goes to the outbox. */
export function CorrectRecordScreen() {
  const params = useParams();
  const entity = isEntity(params.entity) ? params.entity : null;
  const user = useCurrentUser();
  const record = useRecord(entity ?? 'egg_collections', entity ? params.id : undefined);
  const flocks = useFlocks();
  const farm = useLiveQuery(() => db.farms.get(user.farmId), [user.farmId]);
  const feedTypes = useLiveQuery(() => db.feedTypes.toArray(), []);
  const flock = record ? flocks?.find((f) => f.id === record.flockId) : undefined;

  let content;
  if (record === undefined || !flocks || !farm || !feedTypes) content = <Skeleton />;
  else if (!record || !flock || !entity)
    content = <EmptyState icon="info" text={t('detail.notFound')} />;
  else {
    content = (
      <CorrectForm
        key={record.id}
        entity={entity}
        record={record}
        flock={flock}
        eggsPerTray={farm.eggsPerTray}
        feedTypes={feedTypes.filter((type) => !type.deletedAt)}
      />
    );
  }
  return (
    <ManagerOnly>
      <TopBar title={t('correct.title')} back />
      <main className="px-4 py-4">{content}</main>
    </ManagerOnly>
  );
}

function CorrectForm({
  entity,
  record,
  flock,
  eggsPerTray,
  feedTypes,
}: {
  entity: SyncEntity;
  record: AnyRecord;
  flock: FlockView;
  eggsPerTray: number;
  feedTypes: FeedType[];
}) {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const today = todayInFarmTz();
  const egg = 'healthyEggs' in record ? record : null;
  const death = 'count' in record ? record : null;
  const feed = 'quantityKg' in record ? record : null;
  const health = 'product' in record ? record : null;

  const [date, setDate] = useState(recordDate(record));
  const [session, setSession] = useState<Session>(egg?.session ?? 'MORNING');
  const [trays, setTrays] = useState(egg ? String(Math.floor(egg.healthyEggs / eggsPerTray)) : '');
  const [loose, setLoose] = useState(egg ? String(egg.healthyEggs % eggsPerTray) : '');
  const [damaged, setDamaged] = useState(egg ? String(egg.damagedEggs) : '');
  const [count, setCount] = useState(death ? String(death.count) : '');
  const [deathType, setDeathType] = useState<MortalityType>(death?.type ?? 'DEATH');
  const [cause, setCause] = useState<MortalityCause | null>(death?.cause ?? null);
  const [healthType, setHealthType] = useState<HealthType>(health?.type ?? 'OBSERVATION');
  const [product, setProduct] = useState(health?.product ?? '');
  const [dose, setDose] = useState(health?.dose ?? '');
  const [method, setMethod] = useState<HealthMethod | null>(health?.method ?? null);
  const [withdrawal, setWithdrawal] = useState(health?.withdrawalUntil ?? '');
  const [feedTypeId, setFeedTypeId] = useState<string | null>(feed?.feedTypeId ?? null);
  const [kg, setKg] = useState(feed ? String(feed.quantityKg) : '');
  const [notes, setNotes] = useState(record.notes ?? '');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** The fields as the server stores them, for comparing with the record. */
  function newValues(): Record<string, unknown> {
    const common = { notes: notes.trim() || null };
    if (egg) {
      return {
        ...common,
        collectionDate: date,
        session,
        healthyEggs: Number(trays || 0) * eggsPerTray + Number(loose || 0),
        damagedEggs: Number(damaged || 0),
      };
    }
    if (death) return { ...common, logDate: date, count: Number(count), type: deathType, cause };
    if (feed) return { ...common, logDate: date, feedTypeId, quantityKg: Number(kg) };
    const observation = healthType === 'OBSERVATION';
    return {
      ...common,
      logDate: date,
      type: healthType,
      product: product.trim() || null,
      dose: dose.trim() || null,
      method,
      withdrawalUntil: observation ? null : withdrawal || null,
    };
  }

  async function validate(values: Record<string, unknown>) {
    const found: Record<string, string | null> = {
      date:
        date > today
          ? t('flocks.dateFuture')
          : date < flock.placementDate
            ? t('entry.dateTooEarly', { date: formatLongDate(flock.placementDate) })
            : null,
      reason: reasonOk(reason) ? null : t('common.reasonRequired'),
    };
    if (egg) {
      const bad = [trays, loose, damaged].some((value) => value !== '' && !wholeNumber(value));
      found.eggs = bad
        ? t('correct.wholeNumber')
        : Number(loose || 0) > eggsPerTray - 1
          ? t('eggs.maxLoose', { max: eggsPerTray - 1 })
          : (values.healthyEggs as number) > MAX_EGGS || (values.damagedEggs as number) > MAX_EGGS
            ? t('eggs.tooMany', { max: MAX_EGGS })
            : null;
      if (!found.eggs && (date !== egg.collectionDate || session !== egg.session)) {
        const clash = await db.eggCollections
          .where('[flockId+collectionDate+session]')
          .equals([egg.flockId, date, session])
          .filter((row) => row.id !== egg.id && !row.deletedAt)
          .first();
        if (clash) {
          found.eggs = t('correct.clash', {
            session: t(`session.${session}`),
            time: formatTime(clash.createdAt),
          });
        }
      }
    }
    if (death) {
      // This record's own birds go back first, so the limit is today's live count plus them.
      const limit = flock.liveCount + death.count;
      const value = Number(count);
      found.count =
        !wholeNumber(count) || value < 1
          ? t('deaths.atLeastOne')
          : value > limit
            ? t('deaths.tooMany', { birds: limit })
            : null;
      found.cause = cause ? null : t('validation.required');
      found.notes = cause === 'OTHER' && !notes.trim() ? t('deaths.noteRequired') : null;
    }
    if (feed) {
      const value = Number(kg);
      found.kg =
        !/^\d+(\.\d)?$/.test(kg) || value <= 0
          ? t('feed.tooSmall')
          : value > MAX_EGGS
            ? t('feed.tooBig')
            : null;
      found.feedType = feedTypeId ? null : t('validation.required');
    }
    if (health) {
      const needsProduct = healthType === 'VACCINATION' || healthType === 'TREATMENT';
      found.product = needsProduct && !product.trim() ? t('health.productRequired') : null;
      found.notes =
        healthType === 'OBSERVATION' && !notes.trim() ? t('health.notesRequired') : null;
      found.withdrawal =
        healthType !== 'OBSERVATION' && withdrawal && withdrawal < date
          ? t('health.withdrawalBefore')
          : null;
    }
    return found;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const values = newValues();
    const found = await validate(values);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    const changes = Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) => (record as unknown as Record<string, unknown>)[key] !== value,
      ),
    );
    if (Object.keys(changes).length === 0) {
      setFormError(t('correct.nothingChanged'));
      return;
    }
    setBusy(true);
    try {
      await queueUpdate(entity, record.id, changes as never, reason.trim(), user.id);
      showToast(t('correct.saved'));
      navigate(-1);
    } finally {
      setBusy(false);
    }
  }

  const numberField = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    error?: string | null,
  ) => (
    <TextField
      label={label}
      value={value}
      onChange={(next) => onChange(next.replace(/\D/g, ''))}
      inputMode="numeric"
      maxLength={7}
      error={error}
    />
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <p className="text-lg font-semibold">{flock.code}</p>
      <div>
        <label htmlFor="correct-date" className="mb-2 block text-base font-semibold text-slate-700">
          {t('detail.date')}
        </label>
        <input
          id="correct-date"
          type="date"
          value={date}
          min={flock.placementDate}
          max={today}
          onChange={(event) => event.target.value && setDate(event.target.value)}
          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
        />
        <ErrorText>{errors.date}</ErrorText>
      </div>

      {egg && (
        <>
          <div>
            <SectionLabel>{t('eggs.session')}</SectionLabel>
            <div className="flex">
              <Segmented
                label={t('eggs.session')}
                options={[
                  { value: 'MORNING', label: t('session.MORNING') },
                  { value: 'EVENING', label: t('session.EVENING') },
                ]}
                value={session}
                onChange={setSession}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {numberField(t('correct.healthyTrays'), trays, setTrays)}
            {numberField(t('correct.healthyLoose'), loose, setLoose)}
          </div>
          {numberField(t('correct.damaged'), damaged, setDamaged)}
          <ErrorText>{errors.eggs}</ErrorText>
        </>
      )}

      {death && (
        <>
          {numberField(t('detail.count'), count, setCount, errors.count)}
          <div>
            <SectionLabel>{t('deaths.type')}</SectionLabel>
            <div className="flex">
              <Segmented
                label={t('deaths.type')}
                options={[
                  { value: 'DEATH', label: t('deaths.DEATH') },
                  { value: 'CULL', label: t('deaths.CULL') },
                ]}
                value={deathType}
                onChange={setDeathType}
              />
            </div>
          </div>
          <ChipGroup
            label={t('deaths.cause')}
            options={CAUSES.map((value) => ({ value, label: t(`cause.${value}`) }))}
            value={cause}
            onChange={setCause}
            error={errors.cause}
          />
        </>
      )}

      {health && (
        <>
          <ChipGroup
            label={t('health.type')}
            options={HEALTH_TYPES.map((value) => ({ value, label: t(`healthType.${value}`) }))}
            value={healthType}
            onChange={(value) => value && setHealthType(value)}
          />
          <TextField
            label={t('health.product')}
            value={product}
            onChange={setProduct}
            maxLength={120}
            error={errors.product}
          />
          <TextField label={t('health.dose')} value={dose} onChange={setDose} maxLength={60} />
          <ChipGroup
            label={t('health.method')}
            options={METHODS.map((value) => ({ value, label: t(`method.${value}`) }))}
            value={method}
            onChange={setMethod}
            allowNone
          />
          {healthType !== 'OBSERVATION' && (
            <div>
              <label
                htmlFor="correct-wd"
                className="mb-2 block text-base font-semibold text-slate-700"
              >
                {t('health.withdrawal')}
              </label>
              <input
                id="correct-wd"
                type="date"
                min={date}
                value={withdrawal}
                onChange={(event) => setWithdrawal(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
              />
              <ErrorText>{errors.withdrawal}</ErrorText>
            </div>
          )}
        </>
      )}

      {feed && (
        <>
          <ChipGroup
            label={t('detail.feedType')}
            options={feedTypes.map((type) => ({ value: type.id, label: type.name }))}
            value={feedTypeId}
            onChange={setFeedTypeId}
            error={errors.feedType}
          />
          <TextField
            label={t('correct.kg')}
            value={kg}
            onChange={(value) => setKg(value.replace(/[^\d.]/g, ''))}
            inputMode="decimal"
            maxLength={9}
            error={errors.kg}
          />
        </>
      )}

      <TextField
        label={t('detail.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={health ? 1000 : 500}
        error={errors.notes}
      />
      <ReasonField value={reason} onChange={setReason} error={errors.reason} />
      <ErrorText>{formError}</ErrorText>
      <BigButton type="submit" icon="check" busy={busy}>
        {t('common.save')}
      </BigButton>
    </form>
  );
}

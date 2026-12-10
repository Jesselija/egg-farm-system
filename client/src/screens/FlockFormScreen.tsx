import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ApiError } from '../api/client';
import { TopBar } from '../components/AppShell';
import { ChipGroup, SectionLabel, Segmented } from '../components/entry';
import { ManagerOnly, OnlineButton, ReasonField } from '../components/manage';
import { BigButton, EmptyState, ErrorText, Skeleton, TextField } from '../components/ui';
import { createFlock, reasonOk, updateFlock, type FlockInput } from '../data/manage';
import { db } from '../db/db';
import type { Flock } from '../db/types';
import { t } from '../i18n';
import { todayInFarmTz } from '../lib/dates';
import { errorText } from '../lib/errors';
import { showToast } from '../lib/toast';

/** S-15 Add / edit flock (owner, manager; needs internet). */
export function FlockFormScreen() {
  const { id } = useParams();
  const flock = useLiveQuery(async () => (id ? ((await db.flocks.get(id)) ?? null) : null), [id]);
  const houses = useLiveQuery(
    async () => (await db.houses.toArray()).filter((house) => !house.deletedAt),
    [],
  );
  const title = id ? t('flocks.editTitle') : t('flocks.newTitle');

  if (flock === undefined || !houses) {
    return (
      <ManagerOnly>
        <TopBar title={title} back />
        <main className="px-4 py-5">
          <Skeleton />
        </main>
      </ManagerOnly>
    );
  }
  return (
    <ManagerOnly>
      <TopBar title={title} back />
      {id && !flock ? (
        <main className="px-4 py-5">
          <EmptyState icon="flocks" text={t('flocks.notFound')} />
        </main>
      ) : (
        <FlockForm
          key={flock?.id ?? 'new'}
          flock={flock}
          houses={houses.map((h) => ({ value: h.id, label: h.name }))}
        />
      )}
    </ManagerOnly>
  );
}

function FlockForm({
  flock,
  houses,
}: {
  flock: Flock | null;
  houses: Array<{ value: string; label: string }>;
}) {
  const navigate = useNavigate();
  const today = todayInFarmTz();
  const [code, setCode] = useState(flock?.code ?? '');
  const [houseId, setHouseId] = useState<string | null>(flock?.houseId ?? houses[0]?.value ?? null);
  const [placementDate, setPlacementDate] = useState(flock?.placementDate ?? today);
  const [age, setAge] = useState(String(flock?.ageAtPlacementWeeks ?? 0));
  const [count, setCount] = useState(flock ? String(flock.initialCount) : '');
  const [stage, setStage] = useState<'REARING' | 'LAYING'>('REARING');
  const [breed, setBreed] = useState(flock?.breed ?? '');
  const [source, setSource] = useState(flock?.source ?? '');
  const [notes, setNotes] = useState(flock?.notes ?? '');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (houses.length === 0) {
    return (
      <main className="flex flex-col gap-4 px-4 py-5">
        <EmptyState icon="home" text={t('flocks.noHouses')} />
        <BigButton icon="home" onClick={() => navigate('/houses')}>
          {t('flocks.goToHouses')}
        </BigButton>
      </main>
    );
  }

  const initialCount = Number(count);
  const values: FlockInput = {
    houseId: houseId ?? '',
    code: code.trim(),
    placementDate,
    ageAtPlacementWeeks: Number(age),
    initialCount,
    breed: breed.trim() || null,
    source: source.trim() || null,
    notes: notes.trim() || null,
  };
  // Changing these changes live counts and ages, so a reason is kept (FR-3.6).
  const needsReason =
    !!flock && (flock.initialCount !== initialCount || flock.placementDate !== placementDate);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = {
      code: values.code ? null : t('validation.required'),
      house: houseId ? null : t('validation.required'),
      placementDate: !placementDate
        ? t('validation.required')
        : placementDate > today
          ? t('flocks.dateFuture')
          : null,
      age: age !== '' && Number(age) <= 120 ? null : t('flocks.ageInvalid'),
      count: Number.isInteger(initialCount) && initialCount > 0 ? null : t('flocks.countInvalid'),
      reason: needsReason && !reasonOk(reason) ? t('flocks.reasonNeeded') : null,
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) return;
    setBusy(true);
    try {
      if (flock) {
        const changes = Object.fromEntries(
          Object.entries(values).filter(([key, value]) => flock[key as keyof FlockInput] !== value),
        ) as Partial<FlockInput>;
        if (Object.keys(changes).length > 0) {
          await updateFlock(flock.id, changes, needsReason ? reason : undefined);
        }
        showToast(t('flocks.saved'));
        navigate(-1);
      } else {
        const created = await createFlock({ ...values, stage });
        showToast(t('flocks.saved'));
        navigate(`/flocks/${created.id}`, { replace: true });
      }
    } catch (error) {
      setFormError(
        error instanceof ApiError && error.code === 'REASON_REQUIRED'
          ? t('flocks.reasonNeeded')
          : errorText(error),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="px-4 py-5">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <TextField
          label={t('flocks.code')}
          hint={t('flocks.codeHint')}
          value={code}
          onChange={setCode}
          error={errors.code}
          maxLength={40}
        />
        <ChipGroup
          label={t('flocks.house')}
          options={houses}
          value={houseId}
          onChange={setHouseId}
          error={errors.house}
        />
        <div>
          <label htmlFor="placement" className="mb-2 block text-base font-semibold text-slate-700">
            {t('flocks.placementDate')}
          </label>
          <input
            id="placement"
            type="date"
            max={today}
            value={placementDate}
            onChange={(event) => setPlacementDate(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
          />
          <ErrorText>{errors.placementDate}</ErrorText>
        </div>
        <TextField
          label={t('flocks.ageAtPlacement')}
          hint={t('flocks.ageAtPlacementHint')}
          value={age}
          onChange={(value) => setAge(value.replace(/\D/g, ''))}
          error={errors.age}
          inputMode="numeric"
          maxLength={3}
        />
        <TextField
          label={t('flocks.initialCount')}
          value={count}
          onChange={(value) => setCount(value.replace(/\D/g, ''))}
          error={errors.count}
          inputMode="numeric"
          maxLength={7}
        />
        {!flock && (
          <div>
            <SectionLabel>{t('flocks.stage')}</SectionLabel>
            <div className="flex">
              <Segmented
                label={t('flocks.stage')}
                options={[
                  { value: 'REARING', label: t('stage.REARING') },
                  { value: 'LAYING', label: t('stage.LAYING') },
                ]}
                value={stage}
                onChange={setStage}
              />
            </div>
          </div>
        )}
        <TextField label={t('flocks.breed')} value={breed} onChange={setBreed} maxLength={80} />
        <TextField label={t('flocks.source')} value={source} onChange={setSource} maxLength={120} />
        <TextField label={t('flocks.notes')} value={notes} onChange={setNotes} maxLength={2000} />
        {needsReason && <ReasonField value={reason} onChange={setReason} error={errors.reason} />}
        <ErrorText>{formError}</ErrorText>
        <OnlineButton type="submit" busy={busy}>
          {t('common.save')}
        </OnlineButton>
      </form>
    </main>
  );
}

import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { TopBar } from '../components/AppShell';
import { BottomSheet } from '../components/entry';
import { Icon } from '../components/Icon';
import { ManagerOnly, OnlineButton } from '../components/manage';
import { BigButton, Card, EmptyState, ErrorText, Skeleton, TextField } from '../components/ui';
import { saveHouse } from '../data/manage';
import { db } from '../db/db';
import type { House } from '../db/types';
import { t } from '../i18n';
import { errorText } from '../lib/errors';
import { showToast } from '../lib/toast';

/** Add or edit one house (name, capacity, notes). Needs internet. */
function HouseSheet({ house, onClose }: { house: House | 'new' | null; onClose: () => void }) {
  const editing = house && house !== 'new' ? house : null;
  const [name, setName] = useState(editing?.name ?? '');
  const [capacity, setCapacity] = useState(editing?.capacity ? String(editing.capacity) : '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const capacityNumber = capacity.trim() === '' ? null : Number(capacity);
    const found = {
      name: name.trim() ? null : t('validation.required'),
      capacity:
        capacityNumber !== null && (!Number.isInteger(capacityNumber) || capacityNumber <= 0)
          ? t('houses.capacityInvalid')
          : null,
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) return;
    setBusy(true);
    try {
      await saveHouse(
        { name: name.trim(), capacity: capacityNumber, notes: notes.trim() || null },
        editing?.id,
      );
      showToast(t('houses.saved'));
      onClose();
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      open={house !== null}
      onClose={onClose}
      title={editing ? t('houses.edit') : t('houses.new')}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField
          label={t('houses.name')}
          hint={t('houses.nameHint')}
          value={name}
          onChange={setName}
          error={errors.name}
          maxLength={60}
        />
        <TextField
          label={t('houses.capacity')}
          value={capacity}
          onChange={(value) => setCapacity(value.replace(/\D/g, ''))}
          error={errors.capacity}
          inputMode="numeric"
          maxLength={7}
        />
        <TextField label={t('houses.notes')} value={notes} onChange={setNotes} maxLength={2000} />
        <ErrorText>{formError}</ErrorText>
        <OnlineButton type="submit" busy={busy}>
          {t('common.save')}
        </OnlineButton>
      </form>
    </BottomSheet>
  );
}

/** S-25 Houses list with add and edit (owner, manager). */
export function HousesScreen() {
  const houses = useLiveQuery(
    async () =>
      (await db.houses.toArray())
        .filter((house) => !house.deletedAt)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    [],
  );
  const [open, setOpen] = useState<House | 'new' | null>(null);

  return (
    <ManagerOnly>
      <TopBar title={t('houses.title')} back />
      <main className="flex flex-col gap-3 px-4 py-5">
        {!houses ? (
          <Skeleton />
        ) : houses.length === 0 ? (
          <EmptyState icon="home" text={t('houses.empty')} />
        ) : (
          houses.map((house) => (
            <button
              key={house.id}
              type="button"
              onClick={() => setOpen(house)}
              className="text-left"
            >
              <Card className="flex items-center gap-3">
                <div className="flex-1">
                  <p className="text-lg font-semibold">{house.name}</p>
                  {house.capacity && (
                    <p className="text-base text-slate-600">
                      {t('houses.capacityValue', { count: house.capacity })}
                    </p>
                  )}
                </div>
                <Icon name="chevron" className="text-slate-500" />
              </Card>
            </button>
          ))
        )}
        <BigButton tone="secondary" icon="plus" onClick={() => setOpen('new')}>
          {t('houses.add')}
        </BigButton>
      </main>
      {open && (
        <HouseSheet
          key={open === 'new' ? 'new' : open.id}
          house={open}
          onClose={() => setOpen(null)}
        />
      )}
    </ManagerOnly>
  );
}

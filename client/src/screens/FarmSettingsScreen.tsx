import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { OnlineButton } from '../components/manage';
import { ErrorText, Skeleton, Switch, TextField } from '../components/ui';
import { updateFarm, type FarmChanges } from '../data/manage';
import { db } from '../db/db';
import type { Farm } from '../db/types';
import { t } from '../i18n';
import { errorText } from '../lib/errors';
import { showToast } from '../lib/toast';

/** S-27 Farm settings (owner only; needs internet). */
export function FarmSettingsScreen() {
  const user = useCurrentUser();
  const farm = useLiveQuery(() => db.farms.get(user.farmId), [user.farmId]);
  if (user.role !== 'OWNER') return <Navigate to="/" replace />;
  return (
    <>
      <TopBar title={t('settings.title')} back />
      <main className="px-4 py-5">
        {farm ? <SettingsForm key={farm.id} farm={farm} /> : <Skeleton />}
      </main>
    </>
  );
}

function SettingsForm({ farm }: { farm: Farm }) {
  const [name, setName] = useState(farm.name);
  const [eggsPerTray, setEggsPerTray] = useState(String(farm.eggsPerTray));
  const [feedTracking, setFeedTracking] = useState(farm.feedTrackingEnabled);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const tray = Number(eggsPerTray);
    const found = {
      name: name.trim().length >= 2 ? null : t('settings.nameShort'),
      eggsPerTray:
        Number.isInteger(tray) && tray >= 1 && tray <= 60 ? null : t('settings.trayInvalid'),
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) return;

    const changes: FarmChanges = {
      ...(name.trim() !== farm.name ? { name: name.trim() } : {}),
      ...(tray !== farm.eggsPerTray ? { eggsPerTray: tray } : {}),
      ...(feedTracking !== farm.feedTrackingEnabled ? { feedTrackingEnabled: feedTracking } : {}),
    };
    if (Object.keys(changes).length === 0) {
      showToast(t('settings.saved'));
      return;
    }
    setBusy(true);
    try {
      await updateFarm(changes);
      showToast(t('settings.saved'));
    } catch (caught) {
      setFormError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <TextField
        label={t('settings.name')}
        value={name}
        onChange={setName}
        error={errors.name}
        maxLength={120}
      />
      <TextField
        label={t('settings.eggsPerTray')}
        hint={t('settings.eggsPerTrayHint')}
        value={eggsPerTray}
        onChange={(value) => setEggsPerTray(value.replace(/\D/g, ''))}
        error={errors.eggsPerTray}
        inputMode="numeric"
        maxLength={2}
      />
      <Switch
        label={t('settings.feedTracking')}
        description={t('settings.feedTrackingHint')}
        checked={feedTracking}
        onChange={setFeedTracking}
      />
      <div>
        <label htmlFor="language" className="mb-1 block text-base font-medium text-slate-700">
          {t('settings.language')}
        </label>
        <select
          id="language"
          disabled
          value="en"
          className="min-h-14 w-full rounded-xl border border-slate-300 bg-slate-100 px-4 text-lg"
        >
          <option value="en">English</option>
        </select>
        <p className="mt-1 text-sm text-slate-600">{t('settings.languageLater')}</p>
      </div>
      <ErrorText>{formError}</ErrorText>
      <OnlineButton type="submit" busy={busy}>
        {t('common.save')}
      </OnlineButton>
    </form>
  );
}

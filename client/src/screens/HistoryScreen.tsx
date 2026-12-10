import { useState } from 'react';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { ChipGroup } from '../components/entry';
import { RecordTabs } from '../components/records';
import { EmptyState, Skeleton } from '../components/ui';
import { useFlocks } from '../data/flocks';
import { t } from '../i18n';

/**
 * S-19 History: the records kept on this phone for one flock — the last 7 days for
 * workers, 90 days for owners and managers (database design 6).
 */
export function HistoryScreen() {
  const user = useCurrentUser();
  const flocks = useFlocks();
  const [chosen, setChosen] = useState<string | null>(null);
  const ordered = flocks
    ? [...flocks].sort((a, b) => Number(a.stage === 'CLOSED') - Number(b.stage === 'CLOSED'))
    : [];
  const flock = ordered.find((f) => f.id === chosen) ?? ordered[0];

  return (
    <>
      <TopBar title={t('history.title')} back />
      <main className="flex flex-col gap-4 px-4 py-4">
        {!flocks ? (
          <Skeleton />
        ) : !flock ? (
          <EmptyState icon="flocks" text={t('flocks.empty')} />
        ) : (
          <>
            {ordered.length > 1 && (
              <ChipGroup
                label={t('entry.flock')}
                options={ordered.map((f) => ({ value: f.id, label: f.code }))}
                value={flock.id}
                onChange={(id) => id && setChosen(id)}
              />
            )}
            <p className="text-sm text-slate-600">
              {user.role === 'WORKER' ? t('history.workerWindow') : t('history.managerWindow')}
            </p>
            <RecordTabs key={flock.id} flockId={flock.id} farmId={user.farmId} />
          </>
        )}
      </main>
    </>
  );
}

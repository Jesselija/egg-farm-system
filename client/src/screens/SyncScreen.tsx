import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { TopBar } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { BigButton, Card, EmptyState } from '../components/ui';
import { db, getDeviceId } from '../db/db';
import type { OutboxEntry } from '../db/types';
import { t } from '../i18n';
import { formatDateTime, formatShortDate } from '../lib/format';
import { syncNow } from '../sync/engine';
import { discardEntry } from '../sync/outbox';
import { useSyncStatus } from '../sync/status';

/** "Eggs · New · Today" — what an outbox entry is about. */
function entryLabel(entry: OutboxEntry): string {
  const record = { ...entry.before, ...entry.record };
  const date = (record.collectionDate ?? record.logDate) as string | undefined;
  return [t(`entity.${entry.entity}`), t(`op.${entry.op}`), date ? formatShortDate(date) : null]
    .filter(Boolean)
    .join(' · ');
}

function ProblemRow({ entry }: { entry: OutboxEntry }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="py-3">
      <p className="font-semibold">{entryLabel(entry)}</p>
      <p className="mt-1 text-base text-red-700">{entry.error?.message}</p>
      {confirming ? (
        <div className="mt-3 rounded-xl bg-red-50 p-3">
          <p className="text-base text-red-900">{t('sync.discardConfirm')}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <BigButton tone="secondary" onClick={() => setConfirming(false)}>
              {t('common.cancel')}
            </BigButton>
            <BigButton tone="danger" onClick={() => void discardEntry(entry.seq!)}>
              {t('sync.okDiscard')}
            </BigButton>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="mt-2 flex min-h-12 items-center gap-1.5 font-semibold text-red-700"
        >
          <Icon name="trash" />
          {t('sync.discard')}
        </button>
      )}
    </li>
  );
}

/** S-24 Sync: connection, last sync, Sync now, and entries still on this phone. */
export function SyncScreen() {
  const status = useSyncStatus();
  const entries = useLiveQuery(() => db.outbox.orderBy('seq').toArray(), []) ?? [];
  const [deviceId, setDeviceId] = useState('');
  useEffect(() => {
    void getDeviceId().then(setDeviceId);
  }, []);

  const problems = entries.filter((entry) => entry.status === 'rejected');
  const waiting = entries.filter((entry) => entry.status === 'pending');

  return (
    <>
      <TopBar title={t('sync.title')} back />
      <main className="flex flex-col gap-4 px-4 py-5">
        <Card>
          <dl className="space-y-2 text-base">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600">{t('sync.internet')}</dt>
              <dd
                className={`font-semibold ${status.online ? 'text-green-800' : 'text-slate-700'}`}
              >
                {status.online ? t('sync.connected') : t('sync.notConnected')}
              </dd>
            </div>
            <div>
              <dd className="text-slate-700">
                {status.lastSyncedAt
                  ? t('sync.lastSynced', { when: formatDateTime(status.lastSyncedAt) })
                  : t('sync.neverSynced')}
              </dd>
            </div>
          </dl>
          {/* Online but the last try failed: the server is asleep, down, or the Wi-Fi has no internet. */}
          {status.online && status.lastError !== null && (
            <p className="mt-2 text-base text-amber-900">{t('sync.serverError')}</p>
          )}
          <BigButton
            className="mt-4"
            icon="sync"
            busy={status.syncing}
            disabled={!status.online}
            onClick={() => void syncNow()}
          >
            {t('sync.now')}
          </BigButton>
        </Card>

        {problems.length > 0 && (
          <Card className="border-red-200">
            <h2 className="text-lg font-semibold text-red-800">
              {t('sync.problemsTitle', { count: problems.length })}
            </h2>
            <ul className="divide-y divide-slate-100">
              {problems.map((entry) => (
                <ProblemRow key={entry.seq} entry={entry} />
              ))}
            </ul>
          </Card>
        )}

        <Card>
          <h2 className="text-lg font-semibold">
            {t('sync.waitingTitle', { count: waiting.length })}
          </h2>
          {waiting.length === 0 ? (
            <EmptyState icon="check" text={t('sync.nothingWaiting')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {waiting.map((entry) => (
                <li key={entry.seq} className="flex min-h-12 items-center gap-2 py-2 text-base">
                  <Icon name="clock" className="h-5 w-5 text-amber-700" />
                  {entryLabel(entry)}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {deviceId && (
          <p className="text-center text-sm text-slate-500">
            {t('sync.thisPhone', { id: deviceId.slice(0, 8) })}
          </p>
        )}
      </main>
    </>
  );
}

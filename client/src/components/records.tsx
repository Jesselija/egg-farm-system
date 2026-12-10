import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useFeedTypeNames, useFlockRecords, useUnsentIds, type AnyRecord } from '../data/records';
import { db } from '../db/db';
import type { EggCollection, SyncEntity } from '../db/types';
import { t } from '../i18n';
import { formatEggs, formatShortDate, formatTrays } from '../lib/format';
import { Icon } from './Icon';
import { Badge, EmptyState, Skeleton } from './ui';

/**
 * The day-by-day record lists on Flock detail (S-14) and History (S-19): tabs for
 * Eggs · Deaths · Health · Feed. Each entry opens its Record detail (S-17).
 */

const rowClasses =
  'flex min-h-14 items-center gap-3 border-b border-slate-100 px-1 py-2 text-base last:border-0';

function RecordRow({
  record,
  entity,
  children,
  unsent,
}: {
  record: AnyRecord;
  entity: SyncEntity;
  children: ReactNode;
  unsent: boolean;
}) {
  return (
    <Link to={`/records/${entity}/${record.id}`} className={rowClasses}>
      <div className="min-w-0 flex-1">{children}</div>
      {unsent && <Badge tone="amber">{t('history.notSent')}</Badge>}
      <Icon name="chevron" className="text-slate-500" />
    </Link>
  );
}

/** Eggs grouped by day: the day's total, then each collection. */
function EggList({ flockId, eggsPerTray }: { flockId: string; eggsPerTray: number }) {
  const rows = useFlockRecords('egg_collections', flockId);
  const unsent = useUnsentIds();
  if (!rows) return <Skeleton />;
  if (rows.length === 0) return <EmptyState icon="egg" text={t('history.noRecords')} />;

  const days = new Map<string, EggCollection[]>();
  for (const row of rows)
    days.set(row.collectionDate, [...(days.get(row.collectionDate) ?? []), row]);

  return (
    <div className="flex flex-col gap-3">
      {[...days.entries()].map(([date, sessions]) => {
        const healthy = sessions.reduce((sum, row) => sum + row.healthyEggs, 0);
        const damaged = sessions.reduce((sum, row) => sum + row.damagedEggs, 0);
        return (
          <section key={date} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <h3 className="flex items-baseline justify-between gap-2 pb-1 font-semibold">
              <span>{formatShortDate(date)}</span>
              <span className="tabular text-base">
                {formatTrays(healthy, eggsPerTray)} · ✖ {damaged}
              </span>
            </h3>
            {[...sessions]
              .sort((a, b) => a.session.localeCompare(b.session) * -1)
              .map((row) => (
                <RecordRow
                  key={row.id}
                  record={row}
                  entity="egg_collections"
                  unsent={unsent.has(row.id)}
                >
                  <span className="font-medium">{t(`session.${row.session}`)}</span>
                  <span className="tabular block text-slate-600">
                    {formatTrays(row.healthyEggs, eggsPerTray)} · ✖ {formatEggs(row.damagedEggs)}
                  </span>
                </RecordRow>
              ))}
          </section>
        );
      })}
    </div>
  );
}

function SimpleList({
  flockId,
  entity,
}: {
  flockId: string;
  entity: Exclude<SyncEntity, 'egg_collections'>;
}) {
  const rows = useFlockRecords(entity, flockId);
  const unsent = useUnsentIds();
  const feedNames = useFeedTypeNames();
  if (!rows) return <Skeleton />;
  if (rows.length === 0) return <EmptyState icon="info" text={t('history.noRecords')} />;

  function describe(record: AnyRecord): string {
    if ('count' in record) {
      return t(`deaths.short${record.type}`, {
        birds: t('common.birds', { count: record.count }),
        cause: t(`cause.${record.cause}`),
      });
    }
    if ('quantityKg' in record) {
      return `${feedNames.get(record.feedTypeId) ?? ''} · ${t('common.kg', { value: record.quantityKg })}`;
    }
    if ('product' in record) {
      return [t(`healthType.${record.type}`), record.product ?? record.notes]
        .filter(Boolean)
        .join(' · ');
    }
    return '';
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3">
      {rows.map((row) => (
        <RecordRow key={row.id} record={row} entity={entity} unsent={unsent.has(row.id)}>
          <span className="font-medium">{formatShortDate(row.logDate)}</span>
          <span className="block truncate text-slate-600">{describe(row)}</span>
        </RecordRow>
      ))}
    </div>
  );
}

const TABS: Array<{ entity: SyncEntity; label: string }> = [
  { entity: 'egg_collections', label: 'tab.eggs' },
  { entity: 'mortality_logs', label: 'tab.deaths' },
  { entity: 'health_logs', label: 'tab.health' },
  { entity: 'feed_logs', label: 'tab.feed' },
];

export function RecordTabs({ flockId, farmId }: { flockId: string; farmId: string }) {
  const [tab, setTab] = useState<SyncEntity>('egg_collections');
  const farm = useLiveQuery(() => db.farms.get(farmId), [farmId]);
  const hasFeedLogs =
    useLiveQuery(() => db.feedLogs.where('flockId').equals(flockId).count(), [flockId]) ?? 0;
  const tabs = TABS.filter(
    (item) => item.entity !== 'feed_logs' || farm?.feedTrackingEnabled || hasFeedLogs > 0,
  );

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" className="flex gap-2">
        {tabs.map((item) => (
          <button
            key={item.entity}
            type="button"
            role="tab"
            aria-selected={tab === item.entity}
            onClick={() => setTab(item.entity)}
            className={`min-h-12 flex-1 rounded-xl border text-base font-semibold text-green-900 ${
              tab === item.entity
                ? 'border-green-700 bg-green-100 ring-1 ring-green-700'
                : 'border-slate-300 bg-white active:bg-green-50'
            }`}
          >
            {t(item.label)}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'egg_collections' ? (
          <EggList flockId={flockId} eggsPerTray={farm?.eggsPerTray ?? 30} />
        ) : (
          <SimpleList key={tab} flockId={flockId} entity={tab} />
        )}
      </div>
    </div>
  );
}

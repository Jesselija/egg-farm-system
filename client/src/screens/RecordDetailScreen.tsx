import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { BottomSheet, SummaryLine } from '../components/entry';
import { ReasonField } from '../components/manage';
import { BigButton, Card, EmptyState, Skeleton } from '../components/ui';
import { reasonOk } from '../data/manage';
import {
  fieldLabel,
  isEntity,
  recordDate,
  useCorrections,
  useFeedTypeNames,
  useRecord,
  useUserNames,
  valueLabel,
  type AnyRecord,
} from '../data/records';
import { db } from '../db/db';
import type { RecordCorrection, SyncEntity } from '../db/types';
import { t } from '../i18n';
import { formatDateTime, formatEggs, formatLongDate, formatTrays } from '../lib/format';
import { showToast } from '../lib/toast';
import { queueDelete } from '../sync/outbox';

function titleFor(entity: SyncEntity, record: AnyRecord | null | undefined): string {
  if (entity === 'egg_collections') {
    return record && 'session' in record
      ? t('detail.eggsTitle', { session: t(`session.${record.session}`) })
      : t('record.eggs');
  }
  return t(
    {
      mortality_logs: 'detail.deathsTitle',
      health_logs: 'detail.healthTitle',
      feed_logs: 'detail.feedTitle',
    }[entity],
  );
}

/** The record's own numbers and words. */
function RecordBody({ record, eggsPerTray }: { record: AnyRecord; eggsPerTray: number }) {
  const feedNames = useFeedTypeNames();
  if ('healthyEggs' in record) {
    return (
      <>
        <SummaryLine
          label={`✔ ${t('eggs.healthy')}`}
          value={
            <>
              {formatTrays(record.healthyEggs, eggsPerTray)}
              <span className="block text-base font-normal text-slate-600">
                ({formatEggs(record.healthyEggs)})
              </span>
            </>
          }
        />
        <SummaryLine label={`✖ ${t('eggs.damaged')}`} value={formatEggs(record.damagedEggs)} />
      </>
    );
  }
  if ('count' in record) {
    return (
      <>
        <SummaryLine label={t('detail.count')} value={valueLabel(record.count)} />
        <SummaryLine label={t('detail.type')} value={t(`deaths.${record.type}`)} />
        <SummaryLine label={t('detail.cause')} value={t(`cause.${record.cause}`)} />
      </>
    );
  }
  if ('quantityKg' in record) {
    return (
      <>
        <SummaryLine label={t('detail.feedType')} value={feedNames.get(record.feedTypeId) ?? '—'} />
        <SummaryLine
          label={t('detail.quantity')}
          value={t('common.kg', { value: record.quantityKg })}
        />
      </>
    );
  }
  return (
    <>
      <SummaryLine label={t('detail.type')} value={t(`healthType.${record.type}`)} />
      {record.product && <SummaryLine label={t('health.product')} value={record.product} />}
      {record.dose && <SummaryLine label={t('health.dose')} value={record.dose} />}
      {record.method && (
        <SummaryLine label={t('health.method')} value={t(`method.${record.method}`)} />
      )}
      {record.withdrawalUntil && (
        <SummaryLine
          label={t('health.withdrawal')}
          value={formatLongDate(record.withdrawalUntil)}
        />
      )}
    </>
  );
}

/** One correction: who, when, what changed and why. */
function CorrectionItem({ item, names }: { item: RecordCorrection; names: Map<string, string> }) {
  const changed = item.newValues
    ? Object.keys(item.newValues).filter((key) => key !== 'updatedAt')
    : [];
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-base">
      <p className="font-semibold">
        {formatDateTime(item.createdAt)} · {item.createdByName}
      </p>
      {item.action === 'DELETE' ? (
        <p>{t('detail.deletedAction')}</p>
      ) : (
        changed.map((key) => (
          <p key={key} className="tabular">
            {fieldLabel(key)}: {valueLabel(item.oldValues[key], names)} →{' '}
            {valueLabel(item.newValues?.[key], names)}
          </p>
        ))
      )}
      <p className="mt-1 text-slate-700">“{item.reason}”</p>
    </li>
  );
}

/** S-17 Record detail, with correction history and Correct / Delete for managers. */
export function RecordDetailScreen() {
  const params = useParams();
  const entity: SyncEntity = isEntity(params.entity) ? params.entity : 'egg_collections';
  const navigate = useNavigate();
  const user = useCurrentUser();
  const record = useRecord(entity, isEntity(params.entity) ? params.id : undefined);
  const names = useUserNames();
  const feedNames = useFeedTypeNames();
  const corrections = useCorrections(params.id);
  const flock = useLiveQuery(
    async () => (record ? await db.flocks.get(record.flockId) : undefined),
    [record?.flockId],
  );
  const farm = useLiveQuery(() => db.farms.get(user.farmId), [user.farmId]);
  const [deleting, setDeleting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isManager = user.role !== 'WORKER';

  if (record === undefined) {
    return (
      <>
        <TopBar title={titleFor(entity, record)} back />
        <main className="px-4 py-5">
          <Skeleton />
        </main>
      </>
    );
  }
  if (!record) {
    return (
      <>
        <TopBar title={titleFor(entity, record)} back />
        <main className="px-4 py-5">
          <EmptyState icon="info" text={t('detail.notFound')} />
        </main>
      </>
    );
  }

  const lastUpdate = [...corrections].reverse().find((item) => item.action === 'UPDATE');
  const allNames = new Map([...names, ...feedNames]);

  async function remove() {
    if (!record) return;
    if (!reasonOk(reason)) {
      setReasonError(t('common.reasonRequired'));
      return;
    }
    setBusy(true);
    try {
      await queueDelete(entity, record.id, reason.trim(), user.id);
      showToast(t('detail.deleted'));
      navigate(-1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TopBar title={titleFor(entity, record)} back />
      <main className="flex flex-col gap-4 px-4 py-4">
        <Card className="space-y-2 text-lg">
          <p className="font-semibold">
            {flock?.code ?? ''} · {formatLongDate(recordDate(record))}
          </p>
          <RecordBody record={record} eggsPerTray={farm?.eggsPerTray ?? 30} />
          {record.notes && <p className="text-base text-slate-700">“{record.notes}”</p>}
          <p className="pt-2 text-base text-slate-600">
            {t('detail.recordedBy', {
              name: names.get(record.createdBy) ?? t('detail.someone'),
              time: formatDateTime(record.createdAt),
            })}
          </p>
          {lastUpdate && (
            <p className="text-base text-slate-600">
              {t('detail.correctedBy', {
                name: lastUpdate.createdByName,
                time: formatDateTime(lastUpdate.createdAt),
              })}
            </p>
          )}
        </Card>

        {isManager && corrections.length > 0 && (
          <section>
            <h2 className="mb-2 text-lg font-semibold">{t('detail.history')}</h2>
            <ul className="flex flex-col gap-2">
              {corrections.map((item) => (
                <CorrectionItem key={item.id} item={item} names={allNames} />
              ))}
            </ul>
          </section>
        )}

        {isManager && (
          <div className="grid grid-cols-2 gap-3">
            <BigButton
              tone="secondary"
              onClick={() => navigate(`/records/${entity}/${record.id}/correct`)}
            >
              {t('detail.correct')}
            </BigButton>
            <BigButton tone="danger" icon="trash" onClick={() => setDeleting(true)}>
              {t('detail.delete')}
            </BigButton>
          </div>
        )}
      </main>

      <BottomSheet
        open={deleting}
        onClose={() => setDeleting(false)}
        title={t('detail.deleteTitle')}
      >
        <p className="mb-4 text-base text-slate-700">{t('detail.deleteBody')}</p>
        <ReasonField value={reason} onChange={setReason} error={reasonError} />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <BigButton tone="secondary" onClick={() => setDeleting(false)} disabled={busy}>
            {t('common.cancel')}
          </BigButton>
          <BigButton tone="danger" icon="trash" busy={busy} onClick={() => void remove()}>
            {t('detail.delete')}
          </BigButton>
        </div>
      </BottomSheet>
    </>
  );
}

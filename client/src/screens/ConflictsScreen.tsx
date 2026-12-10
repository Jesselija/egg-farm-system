import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../api/client';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { ManagerOnly, OnlineButton, ReasonField } from '../components/manage';
import { Card, EmptyState, ErrorText, Skeleton } from '../components/ui';
import { reasonOk, resolveConflict } from '../data/manage';
import { db } from '../db/db';
import type { Session, SyncConflict } from '../db/types';
import { t } from '../i18n';
import { errorText } from '../lib/errors';
import { formatDateTime, formatShortDate, formatTrays } from '../lib/format';
import { showToast } from '../lib/toast';

interface EggValues {
  flockId: string;
  collectionDate: string;
  session: Session;
  healthyEggs: number;
  damagedEggs: number;
}

/** The egg values of the entry that arrived second. */
function incomingEggs(conflict: SyncConflict): EggValues {
  return conflict.incoming as unknown as EggValues;
}

function useFlockCodes(): Map<string, string> {
  const flocks = useLiveQuery(() => db.flocks.toArray(), []) ?? [];
  return new Map(flocks.map((flock) => [flock.id, flock.code]));
}

function summary(conflict: SyncConflict, codes: Map<string, string>): string {
  const eggs = incomingEggs(conflict);
  return t('conflicts.summary', {
    flock: codes.get(eggs.flockId) ?? '',
    session: t(`session.${eggs.session}`),
    date: formatShortDate(eggs.collectionDate),
  });
}

/** S-21 list: conflicts waiting for a decision (owner, manager). */
export function ConflictsScreen() {
  const conflicts = useLiveQuery(
    async () =>
      (await db.syncConflicts.where('status').equals('PENDING').toArray()).sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      ),
    [],
  );
  const codes = useFlockCodes();
  return (
    <ManagerOnly>
      <TopBar title={t('conflicts.title')} back />
      <main className="flex flex-col gap-3 px-4 py-5">
        {!conflicts ? (
          <Skeleton />
        ) : conflicts.length === 0 ? (
          <EmptyState icon="check" text={t('conflicts.none')} />
        ) : (
          conflicts.map((conflict) => (
            <Link key={conflict.id} to={`/conflicts/${conflict.id}`}>
              <Card className="flex items-center gap-3">
                <Icon name="alert" className="text-red-700" />
                <p className="flex-1 text-base font-semibold">{summary(conflict, codes)}</p>
                <Icon name="chevron" className="text-slate-500" />
              </Card>
            </Link>
          ))
        )}
      </main>
    </ManagerOnly>
  );
}

function EntryCard({
  heading,
  values,
  eggsPerTray,
}: {
  heading: string;
  values: { healthyEggs: number; damagedEggs: number } | null;
  eggsPerTray: number;
}) {
  return (
    <Card>
      <p className="text-sm font-bold tracking-wide text-slate-600">{heading}</p>
      {values ? (
        <p className="tabular mt-1 text-lg font-semibold">
          ✔ {formatTrays(values.healthyEggs, eggsPerTray)} · ✖ {values.damagedEggs}
        </p>
      ) : (
        <p className="mt-1 text-base text-slate-600">{t('conflicts.existingGone')}</p>
      )}
    </Card>
  );
}

/** S-21 review: compare both entries, then keep the first or use the later one. */
export function ConflictReviewScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const conflict = useLiveQuery(
    async () => (id ? ((await db.syncConflicts.get(id)) ?? null) : null),
    [id],
  );
  const farm = useLiveQuery(() => db.farms.get(user.farmId), [user.farmId]);
  const codes = useFlockCodes();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'KEEP_EXISTING' | 'REPLACE' | null>(null);

  async function decide(resolution: 'KEEP_EXISTING' | 'REPLACE') {
    if (!conflict) return;
    if (resolution === 'REPLACE' && !reasonOk(reason)) {
      setReasonError(t('common.reasonRequired'));
      return;
    }
    setReasonError(null);
    setError(null);
    setBusy(resolution);
    try {
      await resolveConflict(conflict.id, resolution, reason);
      showToast(t('conflicts.resolved'));
      navigate('/conflicts', { replace: true });
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === 'REASON_REQUIRED'
          ? t('common.reasonRequired')
          : errorText(caught),
      );
    } finally {
      setBusy(null);
    }
  }

  let content;
  if (conflict === undefined || !farm) content = <Skeleton />;
  else if (!conflict || conflict.status !== 'PENDING') {
    content = <EmptyState icon="check" text={t('conflicts.none')} />;
  } else {
    const existing = conflict.existingRecord;
    content = (
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-lg font-semibold">{summary(conflict, codes)}</p>
          <p className="text-base text-slate-600">{t('conflicts.explain')}</p>
        </div>
        <EntryCard
          heading={t('conflicts.savedFirst', {
            name: existing?.createdByName ?? '',
            time: existing ? formatDateTime(existing.createdAt) : '',
          })}
          values={existing}
          eggsPerTray={farm.eggsPerTray}
        />
        <EntryCard
          heading={t('conflicts.sentLater', {
            name: conflict.incoming.createdByName,
            time: formatDateTime(conflict.createdAt),
          })}
          values={incomingEggs(conflict)}
          eggsPerTray={farm.eggsPerTray}
        />
        <ReasonField
          value={reason}
          onChange={setReason}
          error={reasonError}
          label={t('conflicts.reasonForReplace')}
        />
        <ErrorText>{error}</ErrorText>
        <div className="grid grid-cols-2 gap-3">
          <OnlineButton
            tone="secondary"
            busy={busy === 'KEEP_EXISTING'}
            disabled={busy !== null}
            onClick={() => void decide('KEEP_EXISTING')}
          >
            {t('conflicts.keepFirst')}
          </OnlineButton>
          <OnlineButton
            busy={busy === 'REPLACE'}
            disabled={busy !== null || !existing}
            onClick={() => void decide('REPLACE')}
          >
            {t('conflicts.useLater')}
          </OnlineButton>
        </div>
      </div>
    );
  }

  return (
    <ManagerOnly>
      <TopBar title={t('conflicts.reviewTitle')} back />
      <main className="px-4 py-4">{content}</main>
    </ManagerOnly>
  );
}

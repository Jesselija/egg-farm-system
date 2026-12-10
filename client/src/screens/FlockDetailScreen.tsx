import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { BottomSheet } from '../components/entry';
import { Icon } from '../components/Icon';
import { OnlineButton } from '../components/manage';
import { RecordTabs } from '../components/records';
import { Badge, BigButton, EmptyState, ErrorText, Skeleton, TextField } from '../components/ui';
import { useFlocks, type FlockView } from '../data/flocks';
import { NEXT_STAGES, changeFlockStage } from '../data/manage';
import type { FlockStage } from '../db/types';
import { t } from '../i18n';
import { errorText } from '../lib/errors';
import { formatLongDate, formatNumber, formatShortDate } from '../lib/format';
import { showToast } from '../lib/toast';

const stageTone = { REARING: 'sky', LAYING: 'green', CLOSED: 'slate' } as const;

function StatTile({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex-1 rounded-xl border border-slate-200 bg-white px-2 py-3 text-center">
      <p className="tabular text-2xl font-bold">{value}</p>
      <p className="text-sm text-slate-600">{label}</p>
    </div>
  );
}

/** S-16 Change stage: only the allowed next stages; closing asks why. Needs internet. */
function StageSheet({ flock, onClose }: { flock: FlockView; onClose: () => void }) {
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<FlockStage | null>(null);

  async function move(stage: FlockStage) {
    if (stage === 'CLOSED' && reason.trim().length < 3) {
      setError(t('flocks.closeReasonRequired'));
      return;
    }
    setBusy(stage);
    setError(null);
    try {
      await changeFlockStage(flock.id, stage, stage === 'CLOSED' ? reason : undefined);
      showToast(t('flocks.stageSaved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(null);
    }
  }

  const next = NEXT_STAGES[flock.stage];
  return (
    <BottomSheet open onClose={onClose} title={`${t('flocks.changeStage')} · ${flock.code}`}>
      <div className="flex flex-col gap-3">
        {next.includes('LAYING') && !closing && (
          <OnlineButton busy={busy === 'LAYING'} onClick={() => void move('LAYING')}>
            {t('flocks.moveToLaying')}
          </OnlineButton>
        )}
        {next.includes('CLOSED') &&
          (closing ? (
            <>
              <TextField
                label={t('flocks.closeReason')}
                hint={t('flocks.closeReasonHint')}
                value={reason}
                onChange={setReason}
                maxLength={200}
                autoFocus
              />
              <OnlineButton
                tone="danger"
                busy={busy === 'CLOSED'}
                onClick={() => void move('CLOSED')}
              >
                {t('flocks.closeFlock')}
              </OnlineButton>
            </>
          ) : (
            <BigButton tone="secondary" icon="cross" onClick={() => setClosing(true)}>
              {t('flocks.closeFlock')}
            </BigButton>
          ))}
        <ErrorText>{error}</ErrorText>
      </div>
    </BottomSheet>
  );
}

/** S-14 Flock detail: numbers at a glance and the day-by-day records. */
export function FlockDetailScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const flocks = useFlocks();
  const [stageOpen, setStageOpen] = useState(false);
  const flock = flocks?.find((f) => f.id === id);
  const isManager = user.role !== 'WORKER';

  if (!flocks) {
    return (
      <>
        <TopBar title={t('flocks.title')} back />
        <main className="px-4 py-5">
          <Skeleton />
        </main>
      </>
    );
  }
  if (!flock) {
    return (
      <>
        <TopBar title={t('flocks.title')} back />
        <main className="px-4 py-5">
          <EmptyState icon="flocks" text={t('flocks.notFound')} />
        </main>
      </>
    );
  }

  const lost = Math.max(0, flock.initialCount - flock.liveCount);
  return (
    <>
      <TopBar title={flock.code} back />
      <main className="flex flex-col gap-4 px-4 py-4">
        <p className="flex flex-wrap items-center gap-2 text-base text-slate-700">
          <Badge tone={stageTone[flock.stage]}>{t(`stage.${flock.stage}`)}</Badge>
          {[flock.houseName, flock.breed].filter(Boolean).join(' · ')}
        </p>
        {flock.stage === 'CLOSED' && flock.closedReason && (
          <p className="text-base text-slate-600">
            {t('flocks.closedBecause', { reason: flock.closedReason })}
          </p>
        )}
        <div className="flex gap-2">
          <StatTile value={formatNumber(flock.liveCount)} label={t('flocks.alive')} />
          <StatTile value={t('common.weeks', { count: flock.ageWeeks })} label={t('flocks.age')} />
          <StatTile value={formatNumber(lost)} label={t('flocks.lost')} />
        </div>
        <p className="text-base text-slate-600">
          {t('flocks.started', {
            birds: formatNumber(flock.initialCount),
            date: formatLongDate(flock.placementDate),
          })}
        </p>
        {flock.withdrawalUntil && (
          <p className="flex items-center gap-1.5 text-base font-medium text-amber-900">
            <Icon name="alert" className="h-5 w-5" />
            {t('flocks.withdrawal', { date: formatShortDate(flock.withdrawalUntil) })}
          </p>
        )}

        <RecordTabs flockId={flock.id} farmId={user.farmId} />

        {isManager && (
          <div className="grid grid-cols-2 gap-3">
            <BigButton tone="secondary" onClick={() => navigate(`/flocks/${flock.id}/edit`)}>
              {t('common.edit')}
            </BigButton>
            {flock.stage !== 'CLOSED' && (
              <BigButton tone="secondary" icon="sync" onClick={() => setStageOpen(true)}>
                {t('flocks.changeStage')}
              </BigButton>
            )}
          </div>
        )}
      </main>
      {stageOpen && <StageSheet flock={flock} onClose={() => setStageOpen(false)} />}
    </>
  );
}

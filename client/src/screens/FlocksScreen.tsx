import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { Badge, BigButton, Card, EmptyState, Skeleton } from '../components/ui';
import { useFlocks, type FlockView } from '../data/flocks';
import { t } from '../i18n';
import { formatBirds, formatShortDate } from '../lib/format';

const stageTone = { REARING: 'amber', LAYING: 'green', CLOSED: 'slate' } as const;

function FlockCard({ flock }: { flock: FlockView }) {
  return (
    <Link to={`/flocks/${flock.id}`} className="block rounded-[20px] active:bg-green-50">
      <Card>
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-lg font-bold tracking-tight">{flock.code}</h2>
          <Badge tone={stageTone[flock.stage]}>{t(`stage.${flock.stage}`)}</Badge>
          <Icon name="chevron" className="text-slate-500" />
        </div>
        <p className="mt-1 text-base text-slate-600">
          {t('flocks.houseAge', {
            house: flock.houseName,
            weeks: t('common.weeks', { count: flock.ageWeeks }),
          })}
        </p>
        {flock.stage !== 'CLOSED' && (
          <p className="tabular mt-2 flex items-center gap-1.5 text-base font-semibold text-slate-800">
            <Icon name="flocks" className="h-4 w-4" />
            {formatBirds(flock.liveCount)}
          </p>
        )}
        {flock.withdrawalUntil && (
          <p className="mt-2 flex items-center gap-1.5 text-base font-medium text-amber-900">
            <Icon name="alert" className="h-5 w-5" />
            {t('flocks.withdrawal', { date: formatShortDate(flock.withdrawalUntil) })}
          </p>
        )}
      </Card>
    </Link>
  );
}

/** S-13 Flocks list; owners and managers can add a flock. */
export function FlocksScreen() {
  const flocks = useFlocks();
  const user = useCurrentUser();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'active' | 'closed'>('active');
  const shown = flocks?.filter((flock) => (tab === 'closed') === (flock.stage === 'CLOSED'));

  return (
    <>
      <TopBar title={t('flocks.title')} icon="flocks" />
      <main className="flex flex-col gap-4 px-4 py-5">
        <h2 className="text-[30px] leading-tight font-bold tracking-[-0.045em]">
          {t('flocks.yourFlocks')}
        </h2>
        <div role="group" className="grid grid-cols-2 gap-2">
          {(['active', 'closed'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
              className={`min-h-12 rounded-xl border text-base font-semibold text-green-900 ${
                tab === value
                  ? 'border-green-700 bg-green-100 ring-1 ring-green-700'
                  : 'border-slate-300 bg-white active:bg-green-50'
              }`}
            >
              {t(`flocks.${value}`)}
            </button>
          ))}
        </div>
        {!shown ? (
          <Skeleton />
        ) : shown.length === 0 ? (
          <EmptyState
            icon="flocks"
            text={t(tab === 'active' ? 'flocks.empty' : 'flocks.emptyClosed')}
          />
        ) : (
          shown.map((flock) => <FlockCard key={flock.id} flock={flock} />)
        )}
        {user.role !== 'WORKER' && (
          <BigButton icon="plus" onClick={() => navigate('/flocks/new')}>
            {t('flocks.add')}
          </BigButton>
        )}
      </main>
    </>
  );
}

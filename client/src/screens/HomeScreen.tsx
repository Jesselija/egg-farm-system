import { useLiveQuery } from 'dexie-react-hooks';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { InstallCard } from '../components/install';
import { Icon, type IconName } from '../components/Icon';
import { Badge, BigButton, Card, EmptyState, Skeleton } from '../components/ui';
import { LAYING_AGE_WEEKS, useFlocks, type FlockView } from '../data/flocks';
import {
  nextSession,
  sessionDone,
  usePendingConflictCount,
  useToday,
  type TodaySummary,
} from '../data/today';
import { db } from '../db/db';
import type { Role, Session } from '../db/types';
import { t } from '../i18n';
import { farmHour } from '../lib/dates';
import {
  formatBirds,
  formatDayMonth,
  formatEggs,
  formatShortDate,
  formatTime,
  formatTrays,
} from '../lib/format';
import { useSyncStatus } from '../sync/status';

/**
 * S-05 / S-06 Home, in the look of the Figma design (10 Dec 2026): today's egg
 * production card, the two collections, alerts and the active flocks.
 */

function useFarm(farmId: string) {
  return useLiveQuery(() => db.farms.get(farmId), [farmId]);
}

function greeting(fullName: string): string {
  const firstName = fullName.trim().split(/\s+/)[0] ?? fullName;
  const hour = farmHour();
  const key = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return t(`home.greeting.${key}`, { name: firstName });
}

export function HomeScreen() {
  const user = useCurrentUser();
  const farm = useFarm(user.farmId);
  const eggsPerTray = farm?.eggsPerTray ?? 30;
  return (
    <>
      <TopBar title={farm?.name ?? ''} icon="egg" subtitle={greeting(user.fullName)} />
      {user.role === 'WORKER' ? (
        <WorkerHome eggsPerTray={eggsPerTray} />
      ) : (
        <ManagerHome eggsPerTray={eggsPerTray} role={user.role} />
      )}
      <div className="px-4 pb-6">
        <InstallCard />
      </div>
    </>
  );
}

/** "Thu 10 Dec · Owner view" and the big "Today's overview" heading. */
function Heading({ date, role }: { date: string; role: Role }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-base font-semibold text-slate-600">
        <Icon name="calendar" />
        <span>
          {formatDayMonth(date)} · {t(`home.view.${role}`)}
        </span>
      </p>
      <h2 className="mt-1.5 text-[30px] leading-tight font-bold tracking-[-0.045em] text-slate-900">
        {t('home.overview')}
      </h2>
    </div>
  );
}

/** Egg illustration from the Figma design, drawn in code (nothing to download). */
function EggArt() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 right-0 h-full w-[40%]"
      viewBox="0 0 204 170"
      preserveAspectRatio="xMaxYMid slice"
    >
      <defs>
        <linearGradient id="egg-shell" x2=".75" y2="1">
          <stop stopColor="#fffbe4" />
          <stop offset="1" stopColor="#ebbe64" />
        </linearGradient>
        <pattern id="egg-speckles" width="13" height="11" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="6" r=".75" fill="#976835" opacity=".46" />
          <circle cx="10" cy="9" r=".45" fill="#976835" opacity=".48" />
        </pattern>
      </defs>
      <g fill="none" stroke="#b5d898" opacity=".23">
        <circle cx="149" cy="92" r="54" />
        <circle cx="149" cy="92" r="72" />
        <circle cx="149" cy="92" r="91" />
        <path d="M57 92h184M149 1v180" strokeDasharray="2 5" />
      </g>
      <ellipse cx="139" cy="136" rx="48" ry="8" fill="#0b3522" opacity=".48" />
      <path
        d="M121 116c-20-14-15-49 1-61 13-10 32 5 38 21 8 20-3 37-17 42-7 2-16 2-22-2Z"
        fill="#dba252"
        transform="translate(26 -12) rotate(12 130 80)"
      />
      <path
        d="M114 134c-24-4-34-22-25-44 7-19 29-43 43-38 16 5 24 32 22 52-3 22-19 34-40 30Z"
        fill="url(#egg-shell)"
      />
      <path
        d="M114 134c-24-4-34-22-25-44 7-19 29-43 43-38 16 5 24 32 22 52-3 22-19 34-40 30Z"
        fill="url(#egg-speckles)"
      />
      <path
        d="M99 97c4-13 12-24 21-30"
        stroke="#fff9d7"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".65"
      />
      <path
        d="M77 56v14m-7-7h14m96 48v10m-5-5h10M153 32v8m-4-4h8"
        stroke="#f7d690"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Dark green card: healthy eggs today in trays, total eggs, damaged and deaths (FR-4.7). */
function ProductionCard({ today, eggsPerTray }: { today: TodaySummary; eggsPerTray: number }) {
  return (
    <section
      aria-label={t('home.production')}
      className="relative isolate overflow-hidden rounded-[22px] bg-green-900 p-5 text-white"
    >
      <EggArt />
      <div className="relative max-w-[64%]">
        <p className="flex items-center gap-2 text-sm font-bold tracking-[0.13em] text-wheat uppercase">
          <Icon name="egg" className="h-4 w-4" />
          {t('home.production')}
        </p>
        <p className="mt-3 text-base font-medium text-leaf">{t('home.healthyEggsToday')}</p>
        <p className="tabular text-[clamp(1.5rem,7vw,2.4rem)] leading-tight font-bold tracking-[-0.055em]">
          {formatTrays(today.healthyEggs, eggsPerTray)}
        </p>
        <p className="mt-1 text-base font-medium text-leaf">
          {t('home.eggsTotal', { eggs: formatEggs(today.healthyEggs) })}
        </p>
        {(today.damagedEggs > 0 || today.deaths > 0) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {today.damagedEggs > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2.5 py-1 text-sm font-bold text-amber-950">
                <Icon name="cross" className="h-4 w-4" />
                {t('home.damagedChip', { eggs: formatEggs(today.damagedEggs) })}
              </span>
            )}
            {today.deaths > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-sm font-bold text-red-800">
                {t('home.deathsChip', { count: today.deaths })}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

const sessionLook: Record<Session, { icon: IconName; tile: string }> = {
  MORNING: { icon: 'sun', tile: 'bg-amber-100 text-amber-800' },
  EVENING: { icon: 'moon', tile: 'bg-sky-100 text-sky-800' },
};

/** Morning and evening: when recorded, healthy trays and damaged eggs (FR-4.7). */
function CollectionsCard({
  today,
  laying,
  eggsPerTray,
}: {
  today: TodaySummary;
  laying: FlockView[];
  eggsPerTray: number;
}) {
  const sessions: Session[] = ['MORNING', 'EVENING'];
  const done = sessions.filter((session) => sessionDone(today, laying, session)).length;
  return (
    <section
      aria-label={t('home.collections')}
      className="overflow-hidden rounded-[20px] border border-slate-200 bg-white"
    >
      <div className="flex min-h-14 items-center justify-between gap-2 px-4">
        <h3 className="text-base font-bold">{t('home.collections')}</h3>
        <span className="text-sm font-semibold text-slate-700">
          {t('home.recordedCount', { done, total: sessions.length })}
        </span>
      </div>
      <ul>
        {sessions.map((session) => {
          const recorded = sessionDone(today, laying, session);
          const at = today.sessionRecordedAt[session];
          const look = sessionLook[session];
          return (
            <li key={session} className="border-t border-slate-200">
              <Link
                to={`/record/eggs?session=${session}`}
                className="flex min-h-[65px] items-center gap-3 px-4 py-2 active:bg-green-50"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${look.tile}`}
                >
                  <Icon name={look.icon} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold">{t(`session.${session}`)}</span>
                  <span className="block text-sm whitespace-nowrap text-slate-600">
                    {recorded && at
                      ? t('home.recordedAt', { time: formatTime(at) })
                      : t('home.notRecorded')}
                  </span>
                </span>
                {at && (
                  <span className="text-right">
                    <span className="tabular flex items-center justify-end gap-1 text-sm font-bold text-green-800">
                      <Icon name="check" className="h-4 w-4" />
                      {formatTrays(today.sessionEggs[session], eggsPerTray)}
                    </span>
                    {today.sessionDamaged[session] > 0 && (
                      <span className="tabular flex items-center justify-end gap-1 text-sm text-red-700">
                        <Icon name="cross" className="h-4 w-4" />
                        {t('home.damagedShort', { count: today.sessionDamaged[session] })}
                      </span>
                    )}
                  </span>
                )}
                <Icon name="chevron" className="text-slate-500" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const stageTone = { REARING: 'amber', LAYING: 'green', CLOSED: 'slate' } as const;

/** Two cards per row: batch, stage, house and age, birds alive. */
function ActiveFlocks({ flocks }: { flocks: FlockView[] }) {
  return (
    <section aria-labelledby="home-active-flocks">
      <div className="mb-2 flex items-center justify-between">
        <h3 id="home-active-flocks" className="text-lg font-bold tracking-tight">
          {t('home.activeFlocks')}
        </h3>
        <Link
          to="/flocks"
          className="flex min-h-12 items-center gap-1 text-base font-bold text-green-700"
        >
          {t('home.viewAll')}
          <Icon name="chevron" className="h-4 w-4" />
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {flocks.map((flock) => (
          <Link
            key={flock.id}
            to={`/flocks/${flock.id}`}
            className="min-h-[98px] rounded-[20px] border border-slate-200 bg-white p-3 active:bg-green-50"
          >
            <span className="block text-base font-bold break-words">{flock.code}</span>
            <span className="mt-1 block">
              <Badge tone={stageTone[flock.stage]}>{t(`stage.${flock.stage}`)}</Badge>
            </span>
            <span className="mt-1 block text-sm text-slate-600">
              {t('flocks.houseAge', {
                house: flock.houseName,
                weeks: t('common.weeks', { count: flock.ageWeeks }),
              })}
            </span>
            <span className="tabular mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <Icon name="flocks" className="h-4 w-4" />
              {formatBirds(flock.liveCount)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function WorkerHome({ eggsPerTray }: { eggsPerTray: number }) {
  const navigate = useNavigate();
  const flocks = useFlocks();
  const today = useToday();

  if (!flocks || !today) {
    return (
      <main className="px-4 py-5">
        <Skeleton />
      </main>
    );
  }

  const laying = flocks.filter((flock) => flock.stage === 'LAYING');
  const next = nextSession(today, laying);

  return (
    <main className="flex flex-col gap-4 px-4 pt-5 pb-4">
      <Heading date={today.date} role="WORKER" />
      {laying.length === 0 ? (
        <EmptyState icon="egg" text={t('home.noLayingFlock')} />
      ) : (
        <>
          {next ? (
            <BigButton
              size="large"
              icon="egg"
              onClick={() => navigate(`/record/eggs?session=${next}`)}
            >
              {t('home.recordSession', { session: t(`session.${next}`) })}
            </BigButton>
          ) : (
            <Card className="flex items-center gap-2 border-green-200 bg-green-100 text-green-900">
              <Icon name="check" />
              <p className="font-semibold">{t('home.bothDone')}</p>
            </Card>
          )}
          <ProductionCard today={today} eggsPerTray={eggsPerTray} />
          <CollectionsCard today={today} laying={laying} eggsPerTray={eggsPerTray} />
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <BigButton tone="secondary" icon="cross" onClick={() => navigate('/record/deaths')}>
          {t('home.recordDeaths')}
        </BigButton>
        <BigButton tone="secondary" icon="heartPlus" onClick={() => navigate('/record/health')}>
          {t('home.reportProblem')}
        </BigButton>
      </div>
    </main>
  );
}

interface Alert {
  key: string;
  icon: IconName;
  text: string;
  tone: 'red' | 'amber' | 'sky';
  to?: string;
}

function AlertRow({ alert }: { alert: Alert }) {
  const tones = {
    red: 'border-red-200 bg-red-50 text-red-900',
    amber: 'border-amber-200 bg-amber-100 text-amber-900',
    sky: 'border-sky-200 bg-sky-50 text-sky-900',
  };
  const body: ReactNode = (
    <>
      <Icon name={alert.icon} className="mt-0.5" />
      <span className="flex-1">{alert.text}</span>
      {alert.to && <Icon name="chevron" className="mt-0.5" />}
    </>
  );
  const classes = `flex min-h-12 items-start gap-2 rounded-2xl border px-3 py-3 text-base font-medium ${tones[alert.tone]}`;
  return alert.to ? (
    <Link to={alert.to} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}

function ManagerHome({ eggsPerTray, role }: { eggsPerTray: number; role: Role }) {
  const navigate = useNavigate();
  const flocks = useFlocks();
  const today = useToday();
  const conflicts = usePendingConflictCount();
  const { problems } = useSyncStatus();

  if (!flocks || !today) {
    return (
      <main className="px-4 py-5">
        <Skeleton />
      </main>
    );
  }

  const active = flocks.filter((flock) => flock.stage !== 'CLOSED');
  if (active.length === 0) {
    return (
      <main className="flex flex-col gap-4 px-4 pt-5 pb-4">
        <Heading date={today.date} role={role} />
        <EmptyState icon="flocks" text={t('home.noFlocks')} />
        <BigButton icon="plus" onClick={() => navigate('/flocks/new')}>
          {t('flocks.add')}
        </BigButton>
      </main>
    );
  }

  const laying = active.filter((flock) => flock.stage === 'LAYING');
  const hour = farmHour();
  const alerts: Alert[] = [];
  if (conflicts > 0) {
    alerts.push({
      key: 'conflicts',
      icon: 'alert',
      tone: 'red',
      to: '/conflicts',
      text: t('home.alert.conflicts', { count: conflicts }),
    });
  }
  if (problems > 0) {
    alerts.push({
      key: 'problems',
      icon: 'alert',
      tone: 'red',
      to: '/sync',
      text: t('home.alert.problems', { count: problems }),
    });
  }
  for (const flock of active) {
    if (flock.withdrawalUntil) {
      alerts.push({
        key: `withdrawal-${flock.id}`,
        icon: 'alert',
        tone: 'amber',
        text: t('home.alert.withdrawal', {
          code: flock.code,
          date: formatShortDate(flock.withdrawalUntil, today.date),
        }),
      });
    }
    if (flock.stage === 'REARING' && flock.ageWeeks >= LAYING_AGE_WEEKS) {
      alerts.push({
        key: `ready-${flock.id}`,
        icon: 'info',
        tone: 'sky',
        to: `/flocks/${flock.id}`,
        text: t('home.alert.readyToLay', { code: flock.code, weeks: flock.ageWeeks }),
      });
    }
  }
  if (laying.length > 0 && hour >= 12 && !sessionDone(today, laying, 'MORNING')) {
    alerts.push({
      key: 'morning',
      icon: 'clock',
      tone: 'amber',
      text: t('home.alert.morningMissing'),
    });
  }
  if (laying.length > 0 && hour >= 19 && !sessionDone(today, laying, 'EVENING')) {
    alerts.push({
      key: 'evening',
      icon: 'clock',
      tone: 'amber',
      text: t('home.alert.eveningMissing'),
    });
  }

  return (
    <main className="flex flex-col gap-4 px-4 pt-5 pb-4">
      <Heading date={today.date} role={role} />

      {alerts.length > 0 && (
        <section className="flex flex-col gap-2" aria-label={t('home.alerts')}>
          {alerts.map((alert) => (
            <AlertRow key={alert.key} alert={alert} />
          ))}
        </section>
      )}

      <ProductionCard today={today} eggsPerTray={eggsPerTray} />
      {laying.length > 0 && (
        <CollectionsCard today={today} laying={laying} eggsPerTray={eggsPerTray} />
      )}
      <ActiveFlocks flocks={active} />

      {laying.length > 0 && (
        <BigButton icon="egg" onClick={() => navigate('/record/eggs')}>
          {t('home.recordEggs')}
        </BigButton>
      )}
    </main>
  );
}

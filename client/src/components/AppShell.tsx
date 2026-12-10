import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useSession } from '../auth/session';
import { db } from '../db/db';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { t } from '../i18n';
import { useStore } from '../lib/store';
import { toasts } from '../lib/toast';
import { pillState, useSyncStatus } from '../sync/status';
import { BottomSheet } from './entry';
import { Icon, type IconName } from './Icon';

/**
 * The frame around every logged-in screen (UI design 3.1): top bar with the screen
 * title and sync pill, the offline banner, the content, and the bottom tabs.
 */

const pillLook: Record<
  ReturnType<typeof pillState>,
  { icon: IconName; classes: string; spin?: boolean }
> = {
  synced: { icon: 'check', classes: 'border-green-200 bg-leaf text-green-800' },
  waiting: { icon: 'clock', classes: 'border-amber-200 bg-amber-100 text-amber-900' },
  syncing: { icon: 'sync', classes: 'border-sky-200 bg-sky-100 text-sky-800', spin: true },
  offline: { icon: 'offline', classes: 'border-slate-300 bg-slate-100 text-slate-700' },
  problems: { icon: 'alert', classes: 'border-red-200 bg-red-50 text-red-800' },
};

/** Sync pill, top right of every screen (UI design 3.2). Tapping opens the Sync screen. */
export function SyncPill() {
  const status = useSyncStatus();
  const state = pillState(status);
  const look = pillLook[state];
  const label = {
    synced: t('sync.synced'),
    waiting: t('sync.waiting', { count: status.pending }),
    syncing: t('sync.syncing'),
    offline: t('sync.offline'),
    problems: t('sync.problems', { count: status.problems }),
  }[state];
  return (
    <Link
      to="/sync"
      aria-label={`${t('sync.title')}: ${label}`}
      className={`flex min-h-12 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold ${look.classes}`}
    >
      <Icon name={look.icon} className="h-4 w-4" spin={look.spin} />
      <span>{label}</span>
    </Link>
  );
}

/** Grey strip shown while offline; can be closed until the app is opened again (UI design 3.3). */
function OfflineBanner() {
  const { online } = useSyncStatus();
  const [closed, setClosed] = useState(false);
  if (online || closed) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2 bg-slate-200 px-4 py-2 text-sm text-slate-800"
    >
      <Icon name="offline" className="mt-0.5 h-4 w-4" />
      <p className="flex-1">{t('sync.offlineBanner')}</p>
      <button
        type="button"
        onClick={() => setClosed(true)}
        aria-label={t('common.close')}
        className="-m-3 flex h-12 w-12 items-center justify-center"
      >
        <Icon name="cross" className="h-4 w-4" />
      </button>
    </div>
  );
}

interface TopBarProps {
  title: ReactNode;
  /** Shows a back button. */
  back?: boolean;
  /** Green square with an icon before the title (main tabs, as in the Figma design). */
  icon?: IconName;
  /** Small line under the title. */
  subtitle?: string;
}

export function TopBar({ title, back = false, icon, subtitle }: TopBarProps) {
  const navigate = useNavigate();
  return (
    <header className="safe-top sticky top-0 z-20 border-b border-slate-200 bg-white">
      <div className="flex min-h-[72px] items-center gap-3 px-4">
        {back && (
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label={t('common.back')}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-green-900 active:bg-green-50"
          >
            <Icon name="back" />
          </button>
        )}
        {icon && !back && (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-700 text-cream">
            <Icon name={icon} className="h-[22px] w-[22px]" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl leading-tight font-bold tracking-tight">{title}</h1>
          {subtitle && (
            <p className="mt-0.5 truncate text-sm font-semibold tracking-wide text-slate-600">
              {subtitle}
            </p>
          )}
        </div>
        <SyncPill />
      </div>
      <OfflineBanner />
    </header>
  );
}

interface Tab {
  to: string;
  label: string;
  icon: IconName;
}

function TabLink({ tab }: { tab: Tab }) {
  return (
    <NavLink
      to={tab.to}
      end={tab.to === '/'}
      className={({ isActive }) =>
        `flex min-h-[66px] flex-col items-center justify-center gap-0.5 rounded-xl text-sm font-semibold ${
          isActive ? 'text-green-700' : 'text-slate-700'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={`flex h-8 w-12 items-center justify-center rounded-xl ${isActive ? 'bg-green-100' : ''}`}
          >
            <Icon name={tab.icon} />
          </span>
          {tab.label}
        </>
      )}
    </NavLink>
  );
}

/** Bottom tabs: Home · Flocks · (＋) Record · More (UI design 3.1). */
function BottomNav({ onRecord }: { onRecord: () => void }) {
  return (
    <nav
      aria-label={t('nav.main')}
      className="safe-bottom fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[480px] border-t border-slate-200 bg-white shadow-[0_-3px_20px_#163b190c]"
    >
      <ul className="flex min-h-[68px] px-2">
        <li className="flex-1">
          <TabLink tab={{ to: '/', label: t('nav.home'), icon: 'home' }} />
        </li>
        <li className="flex-1">
          <TabLink tab={{ to: '/flocks', label: t('nav.flocks'), icon: 'flocks' }} />
        </li>
        <li className="flex-1">
          <button
            type="button"
            onClick={onRecord}
            className="flex min-h-[66px] w-full flex-col items-center justify-center gap-0.5 text-sm font-semibold text-slate-700"
          >
            <span className="flex h-9 w-11 items-center justify-center rounded-xl bg-amber-500 text-amber-950">
              <Icon name="plus" className="h-6 w-6" />
            </span>
            {t('nav.record')}
          </button>
        </li>
        <li className="flex-1">
          <TabLink tab={{ to: '/more', label: t('nav.more'), icon: 'menu' }} />
        </li>
      </ul>
    </nav>
  );
}

/** S-07 Record sheet: Eggs, Deaths, Health (or "Report a problem"), Feed. */
function RecordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const state = useSession();
  const farmId = state.status === 'loggedIn' ? state.user.farmId : '';
  const farm = useLiveQuery(() => db.farms.get(farmId), [farmId]);
  const isWorker = state.status === 'loggedIn' && state.user.role === 'WORKER';
  const tiles: Array<{ to: string; label: string; hint: string; icon: IconName; tone: string }> = [
    {
      to: '/record/eggs',
      label: t('record.eggs'),
      hint: t('record.eggsHint'),
      icon: 'egg',
      tone: 'bg-amber-100 text-amber-800',
    },
    {
      to: '/record/deaths',
      label: t('record.deaths'),
      hint: t('record.deathsHint'),
      icon: 'cross',
      tone: 'bg-red-50 text-red-800',
    },
    {
      to: '/record/health',
      label: t(isWorker ? 'record.problem' : 'record.health'),
      hint: t(isWorker ? 'record.problemHint' : 'record.healthHint'),
      icon: 'heartPlus',
      tone: 'bg-green-100 text-green-900',
    },
  ];
  if (farm?.feedTrackingEnabled) {
    tiles.push({
      to: '/record/feed',
      label: t('record.feed'),
      hint: t('record.feedHint'),
      icon: 'leaf',
      tone: 'bg-sky-100 text-sky-800',
    });
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={t('record.title')} closeButton>
      <div className="grid grid-cols-2 gap-2">
        {tiles.map((tile) => (
          <button
            key={tile.to}
            type="button"
            onClick={() => {
              onClose();
              navigate(tile.to);
            }}
            className={`flex min-h-24 flex-col items-start justify-center gap-1 rounded-2xl p-3 text-left active:brightness-95 ${tile.tone}`}
          >
            <Icon name={tile.icon} className="mb-1 h-6 w-6" />
            <span className="text-lg font-bold">{tile.label}</span>
            <span className="text-sm font-medium opacity-90">{tile.hint}</span>
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}

export function ToastHost() {
  const list = useStore(toasts);
  const tones = {
    success: 'bg-green-800 text-white',
    info: 'bg-slate-800 text-white',
    warning: 'bg-amber-500 text-slate-900',
  };
  const icons: Record<keyof typeof tones, IconName> = {
    success: 'check',
    info: 'info',
    warning: 'alert',
  };
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex flex-col items-center gap-2 px-4"
    >
      {list.map((toast) => (
        <div
          key={toast.id}
          className={`flex max-w-[440px] items-center gap-2 rounded-xl px-4 py-3 text-base font-medium shadow-lg ${tones[toast.tone]}`}
        >
          <Icon name={icons[toast.tone]} />
          {toast.text}
        </div>
      ))}
    </div>
  );
}

/** Offers to load a new version of the app when one has been downloaded. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-40 mx-auto flex max-w-[480px] items-center gap-3 bg-green-900 px-4 py-3 text-white">
      <p className="flex-1 text-base">{t('update.available')}</p>
      <button
        type="button"
        onClick={() => void updateServiceWorker(true)}
        className="min-h-12 rounded-xl bg-amber-500 px-4 font-semibold text-amber-950"
      >
        {t('update.reload')}
      </button>
    </div>
  );
}

/**
 * Layout for logged-in screens: content in a 480 px column above the tabs. Entry
 * screens (/record/…) hide the tabs to leave room for the number pad.
 */
export function AppShell() {
  const { pathname } = useLocation();
  const [recordOpen, setRecordOpen] = useState(false);
  const entryScreen = pathname.startsWith('/record');
  return (
    <div
      className={`mx-auto min-h-dvh max-w-[480px] bg-slate-50 shadow-[0_0_65px_#223f2520] ${entryScreen ? 'pb-6' : 'pb-28'}`}
    >
      <Outlet />
      {!entryScreen && <BottomNav onRecord={() => setRecordOpen(true)} />}
      <RecordSheet open={recordOpen} onClose={() => setRecordOpen(false)} />
    </div>
  );
}

/** Layout for screens without tabs (setup, login, change PIN). */
export function PlainShell() {
  return (
    <div className="mx-auto min-h-dvh max-w-[480px] bg-slate-50 shadow-[0_0_65px_#223f2520]">
      <Outlet />
    </div>
  );
}

import { Link } from 'react-router';
import packageInfo from '../../package.json';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { Icon, type IconName } from '../components/Icon';
import { useStartInstall } from '../components/install';
import { Badge } from '../components/ui';
import { usePendingConflictCount } from '../data/today';
import type { Role } from '../db/types';
import { t } from '../i18n';

interface Item {
  to: string;
  label: string;
  icon: IconName;
  roles: Role[];
}

const ALL: Role[] = ['OWNER', 'MANAGER', 'WORKER'];
const MANAGERS: Role[] = ['OWNER', 'MANAGER'];
const OWNER: Role[] = ['OWNER'];

/**
 * S-22 More: History · Sync · Conflicts · Users · Houses · Feed types · Farm settings
 * · Profile · Install app. Rows a role cannot use are not shown.
 */
const items: Item[] = [
  { to: '/history', label: 'more.history', icon: 'clock', roles: ALL },
  { to: '/sync', label: 'more.sync', icon: 'sync', roles: ALL },
  { to: '/conflicts', label: 'more.conflicts', icon: 'alert', roles: MANAGERS },
  { to: '/users', label: 'more.users', icon: 'users', roles: MANAGERS },
  { to: '/houses', label: 'more.houses', icon: 'barn', roles: MANAGERS },
  { to: '/feed-types', label: 'more.feedTypes', icon: 'leaf', roles: MANAGERS },
  { to: '/settings', label: 'more.settings', icon: 'sliders', roles: OWNER },
  { to: '/profile', label: 'more.profile', icon: 'user', roles: ALL },
];

export function MoreScreen() {
  const user = useCurrentUser();
  const conflicts = usePendingConflictCount();
  const installing = useStartInstall();
  return (
    <>
      <TopBar title={t('more.title')} icon="menu" />
      <main className="px-4 py-5">
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-[20px] border border-slate-200 bg-white">
          {items
            .filter((item) => item.roles.includes(user.role))
            .map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="flex min-h-16 items-center gap-3 px-4 text-lg font-semibold active:bg-green-50"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-100 text-green-800">
                    <Icon name={item.icon} />
                  </span>
                  <span className="flex-1">{t(item.label)}</span>
                  {item.to === '/conflicts' && conflicts > 0 && (
                    <Badge tone="red">{t('conflicts.badge', { count: conflicts })}</Badge>
                  )}
                  <Icon name="chevron" className="text-slate-500" />
                </Link>
              </li>
            ))}
          {installing.available && (
            <li>
              <button
                type="button"
                onClick={installing.start}
                className="flex min-h-16 w-full items-center gap-3 px-4 text-left text-lg font-semibold active:bg-green-50"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-100 text-green-800">
                  <Icon name="phone" />
                </span>
                <span className="flex-1">{t('more.install')}</span>
                <Icon name="chevron" className="text-slate-500" />
              </button>
            </li>
          )}
        </ul>
        {installing.sheet}
        <p className="mt-6 text-center text-sm text-slate-500">
          {t('common.version', { version: packageInfo.version })}
        </p>
      </main>
    </>
  );
}

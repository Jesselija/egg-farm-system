import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useCurrentUser } from '../auth/session';
import { t } from '../i18n';
import { useSyncStatus } from '../sync/status';
import { NoteField } from './entry';
import { BigButton } from './ui';

/** Screens for owners and managers only; a worker who opens one is sent Home. */
export function ManagerOnly({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  if (user.role === 'WORKER') return <Navigate to="/" replace />;
  return <>{children}</>;
}

/**
 * A save button for changes that need internet. Offline it is disabled and says
 * "Needs internet" (UI design section 4).
 */
export function OnlineButton({
  children,
  onClick,
  busy,
  tone,
  type = 'button',
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  busy?: boolean;
  tone?: 'primary' | 'secondary' | 'danger';
  type?: 'button' | 'submit';
  disabled?: boolean;
}) {
  const { online } = useSyncStatus();
  return (
    <BigButton
      type={type}
      tone={tone}
      icon={online ? 'check' : 'offline'}
      onClick={onClick}
      busy={busy}
      disabled={!online || disabled}
    >
      {online ? children : t('common.needsInternet')}
    </BigButton>
  );
}

/** Required reason box for corrections, deletes and conflict decisions. */
export function ReasonField({
  value,
  onChange,
  error,
  label = t('common.reason'),
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  label?: string;
}) {
  return (
    <div>
      <NoteField value={value} onChange={onChange} label={label} open error={error} />
      {!error && <p className="mt-1 text-sm text-slate-600">{t('common.reasonHint')}</p>}
    </div>
  );
}

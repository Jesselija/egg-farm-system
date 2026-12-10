import { useState } from 'react';
import { useNavigate } from 'react-router';
import { logout, useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { BigButton, Card, ErrorText } from '../components/ui';
import { db } from '../db/db';
import { t } from '../i18n';
import { errorText, isOffline } from '../lib/errors';
import { formatPhoneInput } from '../lib/validation';
import { syncNow } from '../sync/engine';

/** Shows "+256772123456" as "0772 123 456". */
function localPhone(phone: string): string {
  return formatPhoneInput(phone.replace(/^\+256/, '0'));
}

/** S-25 Profile: who is logged in, change PIN and log out. */
export function ProfileScreen() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Number of unsent entries the user must agree to lose. */
  const [unsentToConfirm, setUnsentToConfirm] = useState(0);

  async function onLogout(discardUnsent = false) {
    setError(null);
    if (isOffline()) {
      setError(t('profile.logoutOffline'));
      return;
    }
    setBusy(true);
    try {
      if (!discardUnsent) {
        // Send what is waiting first, so nothing is lost by logging out.
        await syncNow();
        const unsent = await db.outbox.count();
        if (unsent > 0) {
          setUnsentToConfirm(unsent);
          return;
        }
      }
      await logout({ discardUnsent });
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TopBar title={t('profile.title')} back />
      <main className="flex flex-col gap-4 px-4 py-5">
        <Card>
          <p className="text-2xl font-bold">{user.fullName}</p>
          <dl className="mt-3 space-y-2 text-base">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600">{t('profile.role')}</dt>
              <dd className="font-semibold">{t(`role.${user.role}`)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600">{t('profile.phone')}</dt>
              <dd className="tabular font-semibold">{localPhone(user.phone)}</dd>
            </div>
          </dl>
        </Card>

        <BigButton tone="secondary" icon="key" onClick={() => navigate('/change-pin')}>
          {t('profile.changePin')}
        </BigButton>

        {unsentToConfirm > 0 ? (
          <Card className="border-red-200 bg-red-50">
            <p className="text-base text-red-900">
              {t('profile.logoutUnsent', { count: unsentToConfirm })}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <BigButton tone="secondary" onClick={() => setUnsentToConfirm(0)}>
                {t('common.cancel')}
              </BigButton>
              <BigButton tone="danger" busy={busy} onClick={() => void onLogout(true)}>
                {t('profile.logout')}
              </BigButton>
            </div>
          </Card>
        ) : (
          <BigButton tone="danger" icon="logout" busy={busy} onClick={() => void onLogout()}>
            {t('profile.logout')}
          </BigButton>
        )}
        <ErrorText>{error}</ErrorText>
      </main>
    </>
  );
}

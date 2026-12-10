import { useEffect, useState } from 'react';
import { OtherUserPendingError, login, recheckSetup, useSession } from '../auth/session';
import { Icon } from '../components/Icon';
import { PinPad } from '../components/Keypad';
import { Card, TextField } from '../components/ui';
import { t } from '../i18n';
import { errorText, isOffline } from '../lib/errors';
import { formatPhoneInput, normalizeUgPhone } from '../lib/validation';

/**
 * S-03 Login: phone number, then the 4-number PIN on big buttons. Logging in starts
 * by itself when the last number is pressed — there is no button to find.
 */
export function LoginScreen() {
  const state = useSession();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void recheckSetup();
    window.addEventListener('online', recheckSetup);
    return () => window.removeEventListener('online', recheckSetup);
  }, []);

  const notice = state.status === 'loggedOut' && state.message ? t(state.message) : null;

  async function submit(fullPin: string) {
    const normalized = normalizeUgPhone(phone);
    setPhoneError(normalized ? null : t('validation.phone'));
    setPinError(null);
    if (!normalized) {
      setPin('');
      return;
    }
    if (isOffline()) {
      setPin('');
      setPinError(t('login.offline'));
      return;
    }
    setBusy(true);
    try {
      await login(normalized, fullPin);
    } catch (error) {
      setPin('');
      setPinError(
        error instanceof OtherUserPendingError
          ? t('login.otherUser', { name: error.previousUserName })
          : errorText(error, {
              INVALID_CREDENTIALS: 'login.wrong',
              VALIDATION_FAILED: 'login.wrong',
              TOO_MANY_ATTEMPTS: 'login.locked',
              ACCOUNT_INACTIVE: 'login.inactive',
            }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="safe-top flex min-h-dvh flex-col gap-5 px-4 py-6">
      <div className="flex items-center justify-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-700 text-amber-50">
          <Icon name="egg" className="h-7 w-7" />
        </div>
        <div>
          <p className="text-base font-semibold text-green-800">{t('app.name')}</p>
          <h1 className="text-2xl font-bold">{t('login.title')}</h1>
        </div>
      </div>

      {notice && (
        <Card className="flex items-start gap-2 border-sky-200 bg-sky-50 text-sky-900">
          <Icon name="info" className="mt-0.5" />
          <p>{notice}</p>
        </Card>
      )}

      <TextField
        label={t('login.phone')}
        value={phone}
        onChange={(value) => setPhone(formatPhoneInput(value))}
        error={phoneError}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0772 123 456"
      />

      <PinPad
        label={t('login.pin')}
        value={pin}
        onChange={(value) => {
          setPin(value);
          if (value) setPinError(null);
        }}
        onComplete={(value) => void submit(value)}
        error={pinError}
        busy={busy}
      />

      <p className="text-center text-base text-slate-600">{t('login.forgot')}</p>
    </main>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../api/client';
import { changePin, useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { PinPad } from '../components/Keypad';
import { Card } from '../components/ui';
import { t } from '../i18n';
import { errorText, isOffline } from '../lib/errors';
import { showToast } from '../lib/toast';
import { checkNewPin } from '../lib/validation';
import { syncNow } from '../sync/engine';

const pinProblemKey = { format: 'validation.pinFormat', weak: 'validation.pinWeak' } as const;

type Stage = 'current' | 'new' | 'repeat';

const stageLabel: Record<Stage, string> = {
  current: 'pin.enterCurrent',
  new: 'pin.enterNew',
  repeat: 'pin.repeatNew',
};

/**
 * S-04 Change PIN, one PIN at a time on the number pad: current, new, new again.
 * Shown first, with no way around it, after a temporary PIN.
 */
export function ChangePinScreen() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const forced = user.mustChangePin;
  const [stage, setStage] = useState<Stage>('current');
  const [value, setValue] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function goTo(next: Stage, message: string | null = null) {
    setStage(next);
    setValue('');
    setError(message);
  }

  async function onComplete(pin: string) {
    if (stage === 'current') {
      setCurrentPin(pin);
      goTo('new');
      return;
    }
    if (stage === 'new') {
      const problem = checkNewPin(pin);
      if (problem) {
        goTo('new', t(pinProblemKey[problem]));
        return;
      }
      setNewPin(pin);
      goTo('repeat');
      return;
    }
    if (pin !== newPin) {
      goTo('new', t('pin.mismatch'));
      return;
    }
    if (isOffline()) {
      goTo('current', t('common.needsInternet'));
      return;
    }
    setBusy(true);
    try {
      await changePin(currentPin, pin);
      showToast(t('pin.saved'));
      void syncNow();
      if (forced) navigate('/', { replace: true });
      else navigate(-1);
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'INVALID_CREDENTIALS') {
        goTo('current', t('pin.wrongCurrent'));
      } else {
        // For example the new PIN is the same as the current one.
        goTo('new', errorText(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TopBar title={t('pin.title')} back={!forced} />
      <main className="flex flex-col gap-5 px-4 py-5">
        {forced && (
          <Card className="flex items-start gap-2 border-amber-200 bg-amber-50 text-amber-900">
            <Icon name="key" className="mt-0.5" />
            <p>{t('pin.firstTime')}</p>
          </Card>
        )}
        <PinPad
          key={stage}
          label={t(stageLabel[stage])}
          hint={stage === 'new' ? t('setup.pinRule') : undefined}
          value={value}
          onChange={setValue}
          onComplete={(pin) => void onComplete(pin)}
          error={error}
          busy={busy}
        />
      </main>
    </>
  );
}

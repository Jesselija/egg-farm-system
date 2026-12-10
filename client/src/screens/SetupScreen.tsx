import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { session, setupFarm } from '../auth/session';
import { Icon } from '../components/Icon';
import { PinPad } from '../components/Keypad';
import { BigButton, TextField } from '../components/ui';
import { t } from '../i18n';
import { errorText, isOffline } from '../lib/errors';
import { checkNewPin, formatPhoneInput, normalizeUgPhone } from '../lib/validation';

const pinProblemKey = { format: 'validation.pinFormat', weak: 'validation.pinWeak' } as const;
const TOTAL_STEPS = 3;

/**
 * S-02 First-time setup: 1 the farm, 2 the owner's name and phone, 3 the PIN
 * (chosen, then entered again). The farm is created as soon as the PINs match.
 */
export function SetupScreen() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [farmName, setFarmName] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [pinStage, setPinStage] = useState<'choose' | 'repeat'>('choose');
  const [chosenPin, setChosenPin] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [pinError, setPinError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toStep2(event: FormEvent) {
    event.preventDefault();
    if (!farmName.trim()) {
      setErrors({ farmName: t('validation.required') });
      return;
    }
    setErrors({});
    setStep(2);
  }

  function toStep3(event: FormEvent) {
    event.preventDefault();
    const found = {
      fullName: fullName.trim() ? null : t('validation.required'),
      phone: normalizeUgPhone(phone) ? null : t('validation.phone'),
    };
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    restartPin(null);
    setStep(3);
  }

  function restartPin(error: string | null) {
    setPin('');
    setChosenPin('');
    setPinStage('choose');
    setPinError(error);
  }

  function goBack() {
    setPinError(null);
    setStep(step === 3 ? 2 : 1);
  }

  async function onPinComplete(value: string) {
    if (pinStage === 'choose') {
      const problem = checkNewPin(value);
      if (problem) {
        restartPin(t(pinProblemKey[problem]));
        return;
      }
      setChosenPin(value);
      setPin('');
      setPinError(null);
      setPinStage('repeat');
      return;
    }
    if (value !== chosenPin) {
      restartPin(t('pin.mismatch'));
      return;
    }
    if (isOffline()) {
      restartPin(t('setup.offline'));
      return;
    }
    setBusy(true);
    try {
      await setupFarm({
        farmName: farmName.trim(),
        fullName: fullName.trim(),
        phone: normalizeUgPhone(phone)!,
        pin: value,
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SETUP_ALREADY_DONE') {
        // Someone finished setup already: go to the login screen.
        session.set({ status: 'loggedOut' });
        return;
      }
      restartPin(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="safe-top flex min-h-dvh flex-col gap-6 px-4 py-6">
      <div className="flex items-center gap-2">
        {step > 1 && (
          <button
            type="button"
            onClick={goBack}
            aria-label={t('common.back')}
            className="-ml-2 flex h-12 w-12 items-center justify-center"
          >
            <Icon name="back" className="h-6 w-6" />
          </button>
        )}
        <div>
          <p className="text-base text-slate-600">
            {t('setup.step', { step, total: TOTAL_STEPS })}
          </p>
          <h1 className="text-2xl font-bold">{t('setup.title')}</h1>
        </div>
      </div>

      {step === 1 && (
        <form onSubmit={toStep2} noValidate className="flex flex-col gap-5">
          <TextField
            label={t('setup.farmName')}
            hint={t('setup.farmNameHint')}
            value={farmName}
            onChange={setFarmName}
            error={errors.farmName}
            maxLength={100}
            autoFocus
          />
          <BigButton type="submit" icon="chevron">
            {t('setup.next')}
          </BigButton>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={toStep3} noValidate className="flex flex-col gap-5">
          <TextField
            label={t('setup.yourName')}
            value={fullName}
            onChange={setFullName}
            error={errors.fullName}
            autoComplete="name"
            maxLength={100}
            autoFocus
          />
          <TextField
            label={t('setup.phone')}
            value={phone}
            onChange={(value) => setPhone(formatPhoneInput(value))}
            error={errors.phone}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0772 123 456"
          />
          <BigButton type="submit" icon="chevron">
            {t('setup.next')}
          </BigButton>
        </form>
      )}

      {step === 3 && (
        <PinPad
          key={pinStage}
          label={t(pinStage === 'choose' ? 'setup.choosePin' : 'setup.repeatPin')}
          hint={pinStage === 'choose' ? t('setup.pinRule') : undefined}
          value={pin}
          onChange={setPin}
          onComplete={(value) => void onPinComplete(value)}
          error={pinError}
          busy={busy}
        />
      )}
    </main>
  );
}

import { t } from '../i18n';
import { PIN_LENGTH, checkNewPin, generatePin } from '../lib/validation';
import { TextField } from './ui';

/** The PIN in big spaced digits, so it can be read out to the worker (UI design S-24). */
export function PinReveal({ pin }: { pin: string }) {
  return (
    <p
      aria-label={t('users.pinIs', { pin: pin.split('').join(' ') })}
      className="tabular rounded-xl bg-green-50 py-4 text-center text-5xl font-bold tracking-[0.4em] text-green-900"
    >
      {pin}
    </p>
  );
}

/** Temporary PIN box with a "Generate" button that fills 4 random, not-easy digits. */
export function TemporaryPinField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (pin: string) => void;
  error?: string | null;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <TextField
            label={t('users.temporaryPin')}
            value={value}
            onChange={(next) => onChange(next.replace(/\D/g, '').slice(0, PIN_LENGTH))}
            inputMode="numeric"
            maxLength={PIN_LENGTH}
            error={error}
          />
        </div>
        <button
          type="button"
          onClick={() => onChange(generatePin())}
          className={`min-h-14 rounded-xl border border-green-700 bg-white px-4 text-lg font-semibold text-green-800 active:bg-green-50 ${
            error ? 'mb-7' : ''
          }`}
        >
          {t('users.generate')}
        </button>
      </div>
      <p className="text-sm text-slate-600">{t('users.temporaryPinHint')}</p>
    </div>
  );
}

/** Error text for a temporary PIN, or null when it is fine. */
export function temporaryPinError(pin: string): string | null {
  const problem = checkNewPin(pin);
  if (problem === 'format') return t('users.pinFormat');
  if (problem === 'weak') return t('users.pinWeak');
  return null;
}

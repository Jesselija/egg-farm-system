import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { PIN_LENGTH } from '../lib/validation';
import { Icon } from './Icon';
import { ErrorText } from './ui';

/**
 * Big on-screen number buttons (UI design 7, "NumberPad"): 64 px tall keys that are
 * easy to hit with a thumb, like a mobile money screen. Used for PINs here and for
 * egg counts in the entry screens. A laptop keyboard's numbers work too.
 */
interface KeypadProps {
  onDigit: (digit: string) => void;
  onDelete: () => void;
  disabled?: boolean;
  /** Optional key in the bottom-left corner (Next, or a decimal point). */
  extraKey?: ReactNode;
  /** Puts the extra key bottom-right and Delete bottom-left (for Next, as in the Figma design). */
  extraKeyRight?: boolean;
  /** Keyboard "." or "," (for kilograms). */
  onDecimal?: () => void;
  /** Keyboard Enter (moves to the next field). */
  onNext?: () => void;
}

export const keyClasses =
  'flex min-h-16 items-center justify-center rounded-xl border border-slate-300 bg-white text-2xl font-semibold text-green-900 active:bg-green-50 disabled:opacity-40';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export function Keypad({
  onDigit,
  onDelete,
  disabled = false,
  extraKey,
  extraKeyRight = false,
  onDecimal,
  onNext,
}: KeypadProps) {
  // Keep the latest handlers for the keyboard listener without re-adding it.
  const handlers = useRef({ onDigit, onDelete, disabled, onDecimal, onNext });
  handlers.current = { onDigit, onDelete, disabled, onDecimal, onNext };

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const current = handlers.current;
      if (current.disabled || isTyping(event.target) || event.metaKey || event.ctrlKey) return;
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        current.onDigit(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        current.onDelete();
      } else if ((event.key === '.' || event.key === ',') && current.onDecimal) {
        event.preventDefault();
        current.onDecimal();
      } else if (event.key === 'Enter' && current.onNext) {
        event.preventDefault();
        current.onNext();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const deleteKey = (
    <button
      type="button"
      disabled={disabled}
      onClick={onDelete}
      aria-label={t('pinpad.delete')}
      className={keyClasses}
    >
      <Icon name="backspace" className="h-7 w-7" />
    </button>
  );

  return (
    <div className="grid grid-cols-3 gap-2">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
        <button
          key={digit}
          type="button"
          disabled={disabled}
          onClick={() => onDigit(digit)}
          className={keyClasses}
        >
          {digit}
        </button>
      ))}
      {extraKeyRight ? deleteKey : <div className="flex">{extraKey}</div>}
      <button type="button" disabled={disabled} onClick={() => onDigit('0')} className={keyClasses}>
        0
      </button>
      {extraKeyRight ? <div className="flex">{extraKey}</div> : deleteKey}
    </div>
  );
}

interface PinPadProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Called with the PIN as soon as the last number is pressed. */
  onComplete: (pin: string) => void;
  error?: string | null;
  hint?: string;
  /** While saving: keys are off and a spinner shows. */
  busy?: boolean;
}

/** A 4-number PIN typed on big buttons; the dots fill in as numbers are pressed. */
export function PinPad({
  label,
  value,
  onChange,
  onComplete,
  error,
  hint,
  busy = false,
}: PinPadProps) {
  // A small shake when an error appears, so it is noticed.
  const [shake, setShake] = useState(false);
  useEffect(() => {
    if (!error) return;
    setShake(true);
    const timer = setTimeout(() => setShake(false), 400);
    return () => clearTimeout(timer);
  }, [error]);

  function press(digit: string) {
    if (busy || value.length >= PIN_LENGTH) return;
    const next = value + digit;
    onChange(next);
    if (next.length === PIN_LENGTH) onComplete(next);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="text-center">
        <p className="text-lg font-semibold">{label}</p>
        {hint && <p className="mt-1 text-sm text-slate-600">{hint}</p>}
      </div>
      <div
        role="status"
        aria-label={t('pinpad.progress', { entered: value.length, total: PIN_LENGTH })}
        className={`flex justify-center gap-4 ${shake ? 'animate-shake' : ''}`}
      >
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span
            key={i}
            className={`h-5 w-5 rounded-full border-2 ${
              i < value.length
                ? error
                  ? 'border-red-600 bg-red-600'
                  : 'border-green-700 bg-green-700'
                : 'border-slate-500'
            }`}
          />
        ))}
      </div>
      <div className="flex min-h-8 justify-center text-center">
        {busy ? (
          <Icon name="sync" spin className="h-6 w-6 text-green-700" />
        ) : (
          <ErrorText>{error}</ErrorText>
        )}
      </div>
      <Keypad onDigit={press} onDelete={() => onChange(value.slice(0, -1))} disabled={busy} />
    </div>
  );
}

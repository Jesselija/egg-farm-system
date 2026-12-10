import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { t } from '../i18n';
import { Icon, type IconName } from './Icon';

/**
 * Basic building blocks (UI design 7). Sizes follow the design rules: primary
 * buttons 56 px tall, every touch target at least 48 px, text at least 16 px.
 */

type Tone = 'primary' | 'secondary' | 'danger' | 'accent';

const toneClasses: Record<Tone, string> = {
  primary:
    'bg-green-700 text-white active:bg-green-800 disabled:bg-slate-200 disabled:text-slate-600',
  accent:
    'bg-amber-500 text-amber-950 active:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-600',
  secondary:
    'bg-white text-green-900 border border-slate-300 active:bg-green-50 disabled:text-slate-500',
  danger: 'bg-red-700 text-white active:bg-red-800 disabled:bg-slate-200 disabled:text-slate-600',
};

interface BigButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: Tone;
  icon?: IconName;
  /** Shows a spinner and blocks double taps (UI design 6, "Saving"). */
  busy?: boolean;
  /** Taller button for the main action on a screen. */
  size?: 'normal' | 'large';
}

export function BigButton({
  tone = 'primary',
  icon,
  busy = false,
  size = 'normal',
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: BigButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy}
      className={`flex w-full items-center justify-center gap-2 rounded-[14px] px-4 font-semibold ${
        size === 'large' ? 'min-h-24 text-xl' : 'min-h-14 text-lg'
      } ${toneClasses[tone]} ${className}`}
      {...rest}
    >
      {busy ? <Icon name="sync" spin /> : icon ? <Icon name={icon} className="h-6 w-6" /> : null}
      {children}
    </button>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-[20px] border border-slate-200 bg-white p-4 ${className}`}>
      {children}
    </div>
  );
}

/** Red error text with a warning icon (UI design 6, "Validation error"). */
export function ErrorText({ children, id }: { children: ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-2 flex items-start gap-1.5 text-base text-red-700">
      <Icon name="alert" className="mt-0.5 h-5 w-5" />
      <span>{children}</span>
    </p>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: string;
  inputMode?: 'text' | 'numeric' | 'tel' | 'decimal';
  autoComplete?: string;
  placeholder?: string;
  type?: 'text' | 'password' | 'tel';
  maxLength?: number;
  autoFocus?: boolean;
  /** Adds a show/hide button (for PINs). */
  revealable?: boolean;
  /** id of a <datalist> with suggestions. */
  list?: string;
}

export function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  inputMode = 'text',
  autoComplete,
  placeholder,
  type = 'text',
  maxLength,
  autoFocus,
  revealable = false,
  list,
}: TextFieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const inputType = revealable && revealed ? 'text' : type;
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
    .filter(Boolean)
    .join(' ');
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-base font-medium text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          type={inputType}
          inputMode={inputMode}
          autoComplete={autoComplete}
          placeholder={placeholder}
          maxLength={maxLength}
          autoFocus={autoFocus}
          list={list}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={`min-h-14 w-full rounded-xl border bg-white px-4 text-lg ${
            revealable ? 'pr-14' : ''
          } ${error ? 'border-red-700 ring-1 ring-red-700' : 'border-slate-300 focus:border-green-700 focus:ring-1 focus:ring-green-700'}`}
        />
        {revealable && (
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            aria-label={revealed ? t('login.hidePin') : t('login.showPin')}
            className="absolute top-1 right-1 flex h-12 w-12 items-center justify-center text-slate-600"
          >
            <Icon name={revealed ? 'eyeOff' : 'eye'} className="h-6 w-6" />
          </button>
        )}
      </div>
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-slate-600">
          {hint}
        </p>
      )}
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </div>
  );
}

/** Icon + one sentence + optional action (UI design 6, "Empty"). */
export function EmptyState({
  icon,
  text,
  action,
}: {
  icon: IconName;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-slate-600">
      <Icon name={icon} className="h-10 w-10 text-slate-500" />
      <p className="text-lg">{text}</p>
      {action}
    </div>
  );
}

/** Grey placeholder blocks while data loads (UI design 6, "Loading"). */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-[20px] bg-slate-200" />
      ))}
    </div>
  );
}

/** Small coloured label with a word — never colour alone (UI design 1, principle 7). */
export function Badge({
  children,
  tone = 'slate',
}: {
  children: ReactNode;
  tone?: 'green' | 'amber' | 'red' | 'slate' | 'sky';
}) {
  const tones = {
    green: 'bg-green-100 text-green-800',
    amber: 'bg-amber-100 text-amber-900',
    red: 'bg-red-50 text-red-800',
    slate: 'bg-slate-100 text-slate-700',
    sky: 'bg-sky-100 text-sky-800',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold tracking-wide ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

/** An on/off switch with its label and an explanation underneath. */
export function Switch({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-4">
      <div className="flex-1">
        <label htmlFor={id} className="block text-base font-semibold text-slate-800">
          {label}
        </label>
        {description && (
          <p id={`${id}-description`} className="mt-1 text-sm text-slate-600">
            {description}
          </p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-description` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        // 48 px tall tap area (UI design rule 3) around a 36 px track.
        className="-my-1.5 flex h-12 w-16 shrink-0 items-center disabled:opacity-50"
      >
        <span
          className={`relative h-9 w-16 rounded-full transition-colors ${
            checked ? 'bg-green-700' : 'bg-slate-300'
          }`}
        >
          <span
            className={`absolute top-1 left-1 h-7 w-7 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
              checked ? 'translate-x-7' : ''
            }`}
          />
        </span>
      </button>
    </div>
  );
}

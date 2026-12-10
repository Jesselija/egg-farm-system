import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useCurrentUser } from '../auth/session';
import { useFlocks } from '../data/flocks';
import { db } from '../db/db';
import { t } from '../i18n';
import { addDays, todayInFarmTz } from '../lib/dates';
import { formatLongDate } from '../lib/format';
import { Icon } from './Icon';
import { BigButton, ErrorText } from './ui';

/**
 * Building blocks for the entry screens (UI design 7): chips, the date choice,
 * bottom sheets, the confirmation sheet, notes and the − / ＋ stepper.
 */

/** Workers may enter records up to 3 days back (same rule as the server). */
export const WORKER_ENTRY_DAYS = 3;

/** What every entry screen needs: who is entering, the farm, flocks and today's date. */
export function useEntryBasics() {
  const user = useCurrentUser();
  const farm = useLiveQuery(() => db.farms.get(user.farmId), [user.farmId]);
  const flocks = useFlocks();
  return {
    user,
    farm,
    flocks,
    today: todayInFarmTz(),
    isManager: user.role !== 'WORKER',
  };
}

/** A short buzz after saving, on phones that support it (Android). */
export function vibrate(): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(40);
}

export function SectionLabel({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <p id={id} className="mb-2 text-base font-semibold text-slate-700">
      {children}
    </p>
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChipGroupProps<T extends string> {
  label: string;
  options: ChipOption<T>[];
  value: T | null;
  onChange: (value: T | null) => void;
  /** Tapping the chosen chip again clears it (for optional choices). */
  allowNone?: boolean;
  error?: string | null;
}

/** One choice from a row of large chips (flock, cause, feed type…). */
export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  allowNone = false,
  error,
}: ChipGroupProps<T>) {
  const labelId = useId();
  return (
    <div>
      <SectionLabel id={labelId}>{label}</SectionLabel>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(selected && allowNone ? null : option.value)}
              className={`flex min-h-12 items-center gap-1.5 rounded-xl border px-4 text-base font-semibold ${
                selected
                  ? 'border-green-700 bg-green-100 text-green-900 ring-1 ring-green-700'
                  : 'border-slate-300 bg-white text-green-900 active:bg-green-50'
              }`}
            >
              {selected && <Icon name="check" className="h-4 w-4" />}
              {option.label}
            </button>
          );
        })}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Two or three side-by-side choices, one always chosen (session, died/culled). */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-1 gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={`min-h-12 flex-1 rounded-xl border px-2 text-base font-semibold text-green-900 ${
            option.value === value
              ? 'border-green-700 bg-green-100 ring-1 ring-green-700'
              : 'border-slate-300 bg-white active:bg-green-50'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function dayLabel(offset: number): string {
  if (offset === 0) return t('common.today');
  if (offset === 1) return t('common.yesterday');
  return t('entry.daysAgo', { count: offset });
}

interface DateChoiceProps {
  value: string;
  onChange: (date: string) => void;
  today: string;
  /** No records before the flock arrived. */
  minDate?: string;
  /** Owners and managers can pick any earlier date. */
  allowPick: boolean;
  compact?: boolean;
}

/** Today / Yesterday / 2 days ago / 3 days ago, plus "Pick a date…" for managers. */
export function DateChoice({
  value,
  onChange,
  today,
  minDate,
  allowPick,
  compact,
}: DateChoiceProps) {
  const id = useId();
  const quick = Array.from({ length: WORKER_ENTRY_DAYS + 1 }, (_, offset) => ({
    date: addDays(today, -offset),
    label: dayLabel(offset),
  })).filter((option) => !minDate || option.date >= minDate);
  const [picking, setPicking] = useState(() => !quick.some((option) => option.date === value));

  return (
    <div className={compact ? '' : 'w-full'}>
      {!compact && (
        <label htmlFor={id} className="mb-2 block text-base font-semibold text-slate-700">
          {t('entry.date')}
        </label>
      )}
      <select
        id={id}
        aria-label={t('entry.date')}
        value={picking ? 'pick' : value}
        onChange={(event) => {
          if (event.target.value === 'pick') {
            setPicking(true);
          } else {
            setPicking(false);
            onChange(event.target.value);
          }
        }}
        className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-semibold"
      >
        {quick.map((option) => (
          <option key={option.date} value={option.date}>
            {option.label}
          </option>
        ))}
        {allowPick && <option value="pick">{t('entry.pickDate')}</option>}
      </select>
      {picking && (
        <input
          type="date"
          aria-label={t('entry.pickDate')}
          value={value}
          min={minDate}
          max={today}
          onChange={(event) => event.target.value && onChange(event.target.value)}
          className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
        />
      )}
    </div>
  );
}

/** Keeps a chosen date inside the allowed range when the flock changes. */
export function useDateInRange(
  date: string,
  setDate: (date: string) => void,
  today: string,
  minDate: string | undefined,
) {
  useEffect(() => {
    if (date > today || (minDate && date < minDate)) setDate(today);
  }, [date, setDate, today, minDate]);
}

/** A panel that slides up from the bottom of the screen (Record sheet, confirmations). */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
  closeButton = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** A ✕ button beside the title. */
  closeButton?: boolean;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center">
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/50"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="safe-bottom relative w-full max-w-[480px] rounded-t-[28px] bg-white px-5 pt-3 pb-5 shadow-xl"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" aria-hidden="true" />
        <div className="mb-4 flex items-center gap-3">
          <h2 id={titleId} className="flex-1 text-xl font-bold tracking-tight">
            {title}
          </h2>
          {closeButton && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-green-900 active:bg-green-50"
            >
              <Icon name="cross" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

/** "Save this …?" sheet with a summary, Go back and Save (UI design S-09). */
export function ConfirmSheet({
  open,
  title,
  onBack,
  onConfirm,
  busy,
  showFinalWarning,
  children,
}: {
  open: boolean;
  title: string;
  onBack: () => void;
  onConfirm: () => void;
  busy: boolean;
  /** Workers cannot change an entry after saving, so they are told. */
  showFinalWarning: boolean;
  children: ReactNode;
}) {
  return (
    <BottomSheet open={open} onClose={onBack} title={title}>
      <div className="space-y-2 text-lg">{children}</div>
      {showFinalWarning && (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-base font-medium text-amber-900">
          <Icon name="alert" className="mt-0.5" />
          {t('entry.finalWarning')}
        </p>
      )}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <BigButton tone="secondary" icon="back" onClick={onBack} disabled={busy}>
          {t('entry.goBack')}
        </BigButton>
        <BigButton icon="check" onClick={onConfirm} busy={busy}>
          {t('entry.save')}
        </BigButton>
      </div>
    </BottomSheet>
  );
}

/** Notes: a small "+ Add note" link that opens a text box (the keyboard only when wanted). */
export function NoteField({
  value,
  onChange,
  label = t('entry.note'),
  open: forcedOpen = false,
  maxLength = 500,
  rows = 2,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  open?: boolean;
  maxLength?: number;
  rows?: number;
  error?: string | null;
}) {
  const id = useId();
  const [opened, setOpened] = useState(false);
  if (!forcedOpen && !opened && !value) {
    return (
      <button
        type="button"
        onClick={() => setOpened(true)}
        className="min-h-12 self-start text-base font-semibold text-green-800"
      >
        {t('entry.addNote')}
      </button>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-base font-semibold text-slate-700">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        maxLength={maxLength}
        autoFocus={opened}
        aria-invalid={error ? true : undefined}
        className={`w-full rounded-xl border bg-white px-4 py-3 text-lg ${
          error
            ? 'border-red-700 ring-1 ring-red-700'
            : 'border-slate-300 focus:border-green-700 focus:ring-1 focus:ring-green-700'
        }`}
      />
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** − number ＋ with big buttons; tapping the number can open the number pad. */
export function Stepper({
  value,
  onChange,
  min,
  max,
  onTapNumber,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  onTapNumber?: () => void;
}) {
  const buttonClasses =
    'flex h-16 w-16 items-center justify-center rounded-xl border border-slate-300 bg-white text-3xl font-bold text-green-900 active:bg-green-50 disabled:opacity-40';
  const numberClasses =
    'tabular flex h-16 flex-1 items-center justify-center rounded-xl border border-green-700 bg-green-100 text-3xl font-bold ring-1 ring-green-700';
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label={t('deaths.fewer')}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className={buttonClasses}
      >
        −
      </button>
      {onTapNumber ? (
        <button
          type="button"
          aria-label={t('deaths.typeNumber')}
          onClick={onTapNumber}
          className={numberClasses}
        >
          {value}
        </button>
      ) : (
        <output aria-live="polite" className={numberClasses}>
          {value}
        </output>
      )}
      <button
        type="button"
        aria-label={t('deaths.more')}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className={buttonClasses}
      >
        ＋
      </button>
    </div>
  );
}

/** "Layers 2026-A · Morning" style summary line used on confirm sheets. */
export function SummaryLine({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-slate-600">{label}</span>
      <span className="tabular text-right font-semibold">{value}</span>
    </div>
  );
}

export function longDate(date: string, today: string): string {
  return date === today ? `${t('common.today')} · ${formatLongDate(date)}` : formatLongDate(date);
}

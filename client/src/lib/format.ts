import { LOCALE, t } from '../i18n';
import { addDays, FARM_TIMEZONE, todayInFarmTz } from './dates';

const numberFormat = new Intl.NumberFormat(LOCALE);

/** 1574 → "1,574" (NFR-13). */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

export interface TrayCount {
  trays: number;
  loose: number;
}

/** Splits eggs into whole trays and loose eggs (BR-2). */
export function toTrays(eggs: number, eggsPerTray: number): TrayCount {
  return { trays: Math.floor(eggs / eggsPerTray), loose: eggs % eggsPerTray };
}

/** Joins trays and loose eggs back into a total. */
export function fromTrays(trays: number, loose: number, eggsPerTray: number): number {
  return trays * eggsPerTray + loose;
}

/**
 * "52 trays + 14", "52 trays" (exact trays) or "14 eggs" (less than a tray)
 * — UI design 2.3.
 */
export function formatTrays(eggs: number, eggsPerTray: number): string {
  const { trays, loose } = toTrays(eggs, eggsPerTray);
  if (trays === 0) return t('common.eggs', { count: loose });
  const trayText = t('common.trays', { count: trays });
  return loose === 0 ? trayText : t('common.traysPlus', { trays: trayText, loose });
}

/** "1,574 eggs" */
export function formatEggs(eggs: number): string {
  return t('common.eggs', { count: eggs });
}

/** "1,700 birds" */
export function formatBirds(birds: number): string {
  return t('common.birds', { count: birds });
}

function dateOf(date: string): Date {
  // Noon UTC is the same calendar day everywhere, so the label never shifts a day.
  return new Date(`${date}T12:00:00.000Z`);
}

/** "Tue 09 Dec" — or "Today" / "Yesterday" (UI design 2.3). */
export function formatShortDate(date: string, today: string = todayInFarmTz()): string {
  if (date === today) return t('common.today');
  if (date === addDays(today, -1)) return t('common.yesterday');
  return new Intl.DateTimeFormat(LOCALE, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(dateOf(date));
}

/** "Thu 10 Dec" — always the date, never "Today" (Home date line). */
export function formatDayMonth(date: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(dateOf(date));
}

/** "09 Dec 2026" */
export function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateOf(date));
}

/** "07:42" in farm time, from an ISO timestamp. */
export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: FARM_TIMEZONE,
  }).format(new Date(iso));
}

/** "Today 07:42" or "Tue 09 Dec 07:42" from an ISO timestamp. */
export function formatDateTime(iso: string): string {
  const day = todayInFarmTz(new Date(iso));
  return `${formatShortDate(day)} ${formatTime(iso)}`;
}

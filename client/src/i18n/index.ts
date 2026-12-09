import en from './en.json';

/**
 * Translation helper. All text shown in the app comes from a language file
 * (NFR-13), so another language can be added later by adding a file such as
 * `lg.json` with the same keys.
 *
 * Values may contain `{name}` placeholders. A value can also be a plural object
 * `{ "one": "...", "other": "..." }`, chosen with the `count` variable.
 */

type PluralForms = { one?: string; other: string };
type Messages = Record<string, string | PluralForms>;

const languages: Record<string, Messages> = { en };

/** Locale used to format numbers and dates (Uganda, English). */
export const LOCALE = 'en-UG';

let current: Messages = languages.en!;
const plurals = new Intl.PluralRules('en');
const numbers = new Intl.NumberFormat(LOCALE);

export function setLanguage(code: string): void {
  current = languages[code] ?? languages.en!;
}

export type Vars = Record<string, string | number>;

/** Numbers are shown with thousands separators: 1574 → "1,574". */
function fill(template: string, vars: Vars): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!(name in vars)) return match;
    const value = vars[name]!;
    return typeof value === 'number' ? numbers.format(value) : value;
  });
}

/** Returns the text for `key`. Unknown keys return the key itself so they are easy to spot. */
export function t(key: string, vars: Vars = {}): string {
  const value = current[key] ?? languages.en![key];
  if (value === undefined) return key;
  if (typeof value === 'string') return fill(value, vars);
  const count = Number(vars.count ?? 0);
  const form = plurals.select(count) === 'one' && value.one ? value.one : value.other;
  return fill(form, vars);
}

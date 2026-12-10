/**
 * What happens to a typed number when a number-pad key is pressed. Kept apart from
 * the screens so the rules can be tested on their own.
 */

/** Adds a digit to a whole-number count: no leading zeros, at most `maxDigits` digits. */
export function typeCount(current: string, digit: string, maxDigits = 6): string {
  const next = `${current}${digit}`.replace(/^0+(?=\d)/, '');
  return next.length > maxDigits ? current : next;
}

/** Adds a key press to a kilogram amount: up to 6 whole digits and one decimal place. */
export function typeKg(current: string, key: string): string {
  if (key === '.') {
    if (current.includes('.')) return current;
    return current === '' ? '0.' : `${current}.`;
  }
  const next = `${current}${key}`.replace(/^0+(?=\d)/, '');
  const [whole = '', decimals] = next.split('.');
  if (whole.length > 6 || (decimals !== undefined && decimals.length > 1)) return current;
  return next;
}

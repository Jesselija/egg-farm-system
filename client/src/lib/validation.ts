/**
 * Phone and PIN rules — the same as the server (server/src/core/phone.ts and pin.ts),
 * so the app can explain a mistake before anything is sent.
 */

/** Any common Ugandan mobile format → "+2567XXXXXXXX", or null if not valid. */
export function normalizeUgPhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, '');
  let local: string;
  if (/^\+256\d+$/.test(digits)) local = digits.slice(4);
  else if (/^256\d+$/.test(digits)) local = digits.slice(3);
  else if (/^0\d+$/.test(digits)) local = digits.slice(1);
  else if (/^\d+$/.test(digits)) local = digits;
  else return null;
  return /^7\d{8}$/.test(local) ? `+256${local}` : null;
}

/** Formats a number while it is typed: "0772123456" → "0772 123 456" (UI design S-03). */
export function formatPhoneInput(input: string): string {
  const cleaned = input.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) {
    const d = cleaned.slice(1, 13);
    return ['+' + d.slice(0, 3), d.slice(3, 6), d.slice(6, 9), d.slice(9, 12)]
      .filter((part) => part && part !== '+')
      .join(' ');
  }
  const d = cleaned.slice(0, 10);
  return [d.slice(0, 4), d.slice(4, 7), d.slice(7, 10)].filter(Boolean).join(' ');
}

/** PINs are 4 digits, like an ATM card or mobile money PIN. */
export const PIN_LENGTH = 4;

/** True for PINs that are too easy to guess: one digit repeated (1111) or a run (1234, 9876). */
export function isWeakPin(pin: string): boolean {
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((digit, i) => digit - digits[i]!);
  return (
    steps.every((step) => step === 0) ||
    steps.every((step) => step === 1) ||
    steps.every((step) => step === -1)
  );
}

export type PinProblem = 'format' | 'weak' | null;

/** Checks a NEW PIN with the same rules as the server. */
export function checkNewPin(pin: string): PinProblem {
  if (!/^\d{4}$/.test(pin)) return 'format';
  return isWeakPin(pin) ? 'weak' : null;
}

/**
 * A random temporary PIN for a new or reset user: 4 digits from the phone's secure
 * random numbers, never an easy one like 1234 or 7777 (UI design S-24).
 */
export function generatePin(): string {
  const values = new Uint32Array(4);
  for (;;) {
    crypto.getRandomValues(values);
    const pin = [...values].map((value) => String(value % 10)).join('');
    if (!isWeakPin(pin)) return pin;
  }
}

import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from './env.js';

/** Hashes a PIN with bcrypt. Plain PINs are never stored or logged. */
export function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, env.BCRYPT_COST);
}

/** Checks a PIN against a stored bcrypt hash. */
export function verifyPin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash);
}

/**
 * A hash of a random value, compared against when a phone number does not exist,
 * so a wrong phone and a wrong PIN take the same time (no hint which one was wrong).
 */
export const DUMMY_PIN_HASH = bcrypt.hashSync(crypto.randomUUID(), env.BCRYPT_COST);

/** PINs are 4 digits, like an ATM card or mobile money PIN (decided 2026-12-10). */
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

/**
 * Rules for any new PIN (setup, change PIN, temporary PINs): exactly 4 digits,
 * not one digit repeated and not a simple run like 1234 or 9876.
 */
export const newPinSchema = z
  .string()
  .regex(/^\d{4}$/, 'PIN must be 4 digits')
  .refine((pin) => !isWeakPin(pin), 'PIN is too easy to guess');

/** A PIN typed at login (only its shape is checked here). */
export const loginPinSchema = z.string().regex(/^\d{4}$/, 'PIN must be 4 digits');

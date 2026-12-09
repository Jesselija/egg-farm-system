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

const WEAK_PINS = new Set(['123456', '654321', '1234567', '7654321', '12345678', '87654321']);

/**
 * Rules for any new PIN (setup, change PIN, temporary PINs):
 * 6–8 digits, not the same digit repeated, not a simple sequence.
 */
export const newPinSchema = z
  .string()
  .regex(/^\d{6,8}$/, 'PIN must be 6 to 8 digits')
  .refine((pin) => !/^(\d)\1+$/.test(pin), 'PIN cannot be the same digit repeated')
  .refine((pin) => !WEAK_PINS.has(pin), 'PIN is too easy to guess');

/** A PIN typed at login (only shape-checked so the rules are not revealed). */
export const loginPinSchema = z.string().regex(/^\d{1,8}$/, 'PIN must be digits only');

import { ApiError, NetworkError } from '../api/client';
import { t } from '../i18n';

/**
 * Turns a failed request into one sentence for the screen. `codes` maps server
 * error codes to language keys for this screen; other client mistakes show the
 * server's own sentence, and server faults a general message.
 */
export function errorText(error: unknown, codes: Record<string, string> = {}): string {
  if (error instanceof NetworkError) return t('errors.network');
  if (error instanceof ApiError) {
    const key = codes[error.code];
    if (key) return t(key);
    if (error.status < 500 && error.message) return error.message;
  }
  return t('errors.unexpected');
}

/** True when the phone says it has no connection at all. */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine;
}

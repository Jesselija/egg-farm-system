import { pino } from 'pino';
import { env } from './env.js';

/**
 * Application logger. Writes JSON lines (easy to search on the hosting dashboard).
 * PINs, tokens and cookies are removed from logs automatically.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.pin',
      '*.currentPin',
      '*.newPin',
      '*.temporaryPin',
      '*.pinHash',
      '*.accessToken',
    ],
    censor: '[hidden]',
  },
});

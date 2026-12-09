import type { ErrorRequestHandler, RequestHandler } from 'express';
import { logger } from './logger.js';

/**
 * Error codes the API can return (API design, section 1.3).
 */
export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'REASON_REQUIRED'
  | 'UNAUTHENTICATED'
  | 'INVALID_CREDENTIALS'
  | 'FORBIDDEN'
  | 'PIN_CHANGE_REQUIRED'
  | 'ACCOUNT_INACTIVE'
  | 'FEED_TRACKING_DISABLED'
  | 'NOT_FOUND'
  | 'DUPLICATE_SESSION'
  | 'ALREADY_EXISTS'
  | 'SETUP_ALREADY_DONE'
  | 'FLOCK_NOT_LAYING'
  | 'FLOCK_CLOSED'
  | 'LIVE_COUNT_EXCEEDED'
  | 'DATE_OUT_OF_RANGE'
  | 'TOO_MANY_ATTEMPTS'
  | 'INTERNAL_ERROR';

const statusByCode: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  REASON_REQUIRED: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  PIN_CHANGE_REQUIRED: 403,
  ACCOUNT_INACTIVE: 403,
  FEED_TRACKING_DISABLED: 403,
  NOT_FOUND: 404,
  DUPLICATE_SESSION: 409,
  ALREADY_EXISTS: 409,
  SETUP_ALREADY_DONE: 409,
  FLOCK_NOT_LAYING: 422,
  FLOCK_CLOSED: 422,
  LIVE_COUNT_EXCEEDED: 422,
  DATE_OUT_OF_RANGE: 422,
  TOO_MANY_ATTEMPTS: 429,
  INTERNAL_ERROR: 500,
};

/**
 * An expected error with a code the phone app understands.
 * Throw it anywhere in a route or service; the error handler turns it into JSON.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = statusByCode[code];
    this.details = details;
  }
}

/** Sends 404 for any /api route that does not exist. */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError('NOT_FOUND', `Route ${req.method} ${req.path} not found.`));
};

/** Last middleware: converts any error into the standard error JSON. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Malformed JSON body sent by a client
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: { code: 'VALIDATION_FAILED', message: 'Request body is not valid JSON.' },
    });
    return;
  }

  logger.error({ err, path: req.path, method: req.method }, 'Unhandled error');
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
  });
};

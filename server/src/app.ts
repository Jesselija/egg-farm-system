import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './core/env.js';
import { errorHandler, notFoundHandler } from './core/errors.js';
import { logger } from './core/logger.js';
import { systemRouter } from './modules/system/system.routes.js';

/**
 * Builds the Express application. Kept separate from index.ts (which starts
 * listening) so tests can use the app without opening a port.
 */
export function createApp() {
  const app = express();

  // Behind the hosting provider's proxy: trust the first hop for client IPs (rate limiting).
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Device-Id'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger }));
  }

  // General limit: 120 requests per minute per IP (login has its own stricter lockout).
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: () => env.NODE_ENV === 'test',
      handler: (_req, res) => {
        res.status(429).json({
          error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many requests. Please slow down.' },
        });
      },
    }),
  );

  // Versioned API. Each feature module mounts its own router here.
  const v1 = Router();
  v1.use(systemRouter);
  app.use('/api/v1', v1);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}

import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './core/env.js';
import { errorHandler, notFoundHandler } from './core/errors.js';
import { logger } from './core/logger.js';
import { serveClient } from './core/static.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { correctionsRouter } from './modules/corrections/corrections.routes.js';
import { eggsRouter } from './modules/eggs/eggs.routes.js';
import { farmRouter } from './modules/farm/farm.routes.js';
import { feedRouter } from './modules/feed/feed.routes.js';
import { flocksRouter } from './modules/flocks/flocks.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { housesRouter } from './modules/houses/houses.routes.js';
import { mortalityRouter } from './modules/mortality/mortality.routes.js';
import { setupRouter } from './modules/setup/setup.routes.js';
import { syncRouter } from './modules/sync/sync.routes.js';
import { systemRouter } from './modules/system/system.routes.js';
import { usersRouter } from './modules/users/users.routes.js';

export interface AppOptions {
  /** Folder with the built phone app (client/dist). Served in production only. */
  clientDir?: string;
}

/**
 * Builds the Express application. Kept separate from index.ts (which starts
 * listening) so tests can use the app without opening a port.
 */
export function createApp(options: AppOptions = {}) {
  const app = express();

  // Behind the hosting provider's proxy: trust the first hop for client IPs (rate limiting).
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // sync_seq columns are BIGINT; send them as plain JSON numbers.
  app.set('json replacer', (_key: string, value: unknown) =>
    typeof value === 'bigint' ? Number(value) : value,
  );

  app.use(helmet());
  // gzip responses: keeps the first download small on mobile data (NFR-4).
  app.use(compression());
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
  v1.use(setupRouter);
  v1.use(authRouter);
  v1.use(farmRouter);
  v1.use(usersRouter);
  v1.use(housesRouter);
  v1.use(flocksRouter);
  v1.use(eggsRouter);
  v1.use(mortalityRouter);
  v1.use(healthRouter);
  v1.use(feedRouter);
  v1.use(correctionsRouter);
  v1.use(syncRouter);
  app.use('/api/v1', v1);

  app.use('/api', notFoundHandler);

  if (options.clientDir && !serveClient(app, options.clientDir)) {
    logger.warn(`Phone app not found in ${options.clientDir}; serving the API only`);
  }

  app.use(errorHandler);

  return app;
}

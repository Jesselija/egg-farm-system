import { Router } from 'express';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';

export const systemRouter = Router();

const APP_VERSION = '1.0.0';

/**
 * GET /api/v1/health — public.
 * Confirms the server and database are up. The phone app also calls it to wake
 * a sleeping free-tier server before syncing.
 */
systemRouter.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    throw new AppError('INTERNAL_ERROR', 'Database is not reachable.');
  }
  res.json({
    data: { status: 'ok', time: new Date().toISOString(), version: APP_VERSION },
  });
});

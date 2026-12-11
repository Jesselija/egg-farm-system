import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { prisma } from './core/db.js';
import { env } from './core/env.js';
import { logger } from './core/logger.js';

// In production the server also serves the built phone app (step g: one free web
// service for both). server/dist/index.js → ../../client/dist
const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
const app = createApp(env.NODE_ENV === 'production' ? { clientDir } : {});

const server = app.listen(env.PORT, () => {
  logger.info(`Egg Farm API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

/** Close connections cleanly when the host stops or restarts the server. */
async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  // Force exit if something hangs
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

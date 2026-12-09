import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { env } from './env.js';

/**
 * Single shared database client.
 *
 * Every database session is limited to 5 seconds per statement and per transaction.
 * The sync design depends on this: a pull only returns rows more than 10 seconds old,
 * and this limit guarantees such rows are already committed (design doc, API section 5.4).
 */
const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
  max: 10,
  options:
    '-c statement_timeout=5000 -c idle_in_transaction_session_timeout=5000 -c transaction_timeout=5000 -c TimeZone=UTC',
});

export const prisma = new PrismaClient({ adapter });

export type Db = typeof prisma;

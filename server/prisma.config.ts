// Prisma CLI configuration (used by `prisma migrate`, `prisma generate`, `prisma studio`).
// `dotenv/config` loads server/.env. Variables that are already set (for example by
// `dotenv -e .env.test`) are NOT overwritten, so the test database can be targeted.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});

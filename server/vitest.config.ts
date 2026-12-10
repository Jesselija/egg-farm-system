import { loadEnvFile } from 'node:process';
import { defineConfig } from 'vitest/config';

// Tests always run against the separate test database in .env.test.
loadEnvFile('.env.test');

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Tests share one database, so run test files one at a time.
    fileParallelism: false,
    testTimeout: 15_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/test/**', 'src/generated/**'],
      reporter: ['text', 'text-summary'],
    },
  },
});

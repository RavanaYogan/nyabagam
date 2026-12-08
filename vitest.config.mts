import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      // Order matters: the exact match is listed before the prefix alias, or
      // '@/...' would never be reached.
      'server-only': path.join(root, 'src/test/server-only.ts'),
      '@': path.join(root, 'src'),
    },
  },
  test: {
    // Pure logic, plus anything that can run against a real SQLite file. A
    // mock of a driver proves nothing about the driver (docs/lessons.md, 10).
    include: ['src/**/*.test.ts'],
    // Live checks call the real model and are skipped unless LIVE=1.
  },
});

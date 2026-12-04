import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { existsSync } from 'node:fs';

if (existsSync(path.resolve(__dirname, '.env'))) {
  process.loadEnvFile?.(path.resolve(__dirname, '.env'));
}

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 15000,
  },
});

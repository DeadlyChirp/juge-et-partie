import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  retries: 0,
  use: { baseURL: process.env['BASE_URL'] ?? 'http://127.0.0.1:8831' },
  webServer: process.env['BASE_URL'] ? undefined : { command: 'pnpm dev', url: 'http://127.0.0.1:8831', reuseExistingServer: true },
});

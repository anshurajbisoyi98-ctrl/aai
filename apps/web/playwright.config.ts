import { defineConfig } from '@playwright/test';

const E2E_DB =
  process.env.E2E_DATABASE_URL ?? 'postgresql://hosp:hosp_dev_only@localhost:5432/hosp_e2e';
const API_PORT = 4300;
const WEB_PORT = 5300;

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  use: { baseURL: `http://localhost:${WEB_PORT}`, viewport: { width: 1024, height: 600 } },
  webServer: [
    {
      command: 'node src/main.ts',
      cwd: '../api',
      port: API_PORT,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: E2E_DB,
        PORT: String(API_PORT),
        SIM_CLOCK: 'true',
        NODE_ENV: 'test',
        WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
      },
    },
    {
      command: 'pnpm exec vite',
      port: WEB_PORT,
      reuseExistingServer: false,
      env: { WEB_PORT: String(WEB_PORT), API_TARGET: `http://localhost:${API_PORT}` },
    },
  ],
});

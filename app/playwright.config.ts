import { defineConfig, devices } from '@playwright/test';

const PANEL_PORT = 4173;
const SETTINGS_PORT = 4174;

export default defineConfig({
  testDir: './test/ui',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PANEL_PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: `npx vite --config static/panel/vite.config.ts --port ${PANEL_PORT} --host 127.0.0.1 --strictPort`,
      env: { VITE_MOCK: '1' },
      url: `http://127.0.0.1:${PANEL_PORT}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: `npx vite --config static/settings/vite.config.ts --port ${SETTINGS_PORT} --host 127.0.0.1 --strictPort`,
      env: { VITE_MOCK: '1' },
      url: `http://127.0.0.1:${SETTINGS_PORT}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});

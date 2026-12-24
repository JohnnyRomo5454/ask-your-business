import { defineConfig } from '@playwright/test';

/** The page is served from a folder inside a folder, compressed, as any static host would. `npm run e2e` builds it first. */
export const PORT = 4173;
const chromium = process.env['AYB_CHROMIUM'];

export default defineConfig({
  testDir: 'apps/web/e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  forbidOnly: true,
  retries: 0,
  reporter: 'line',
  webServer: { command: `node apps/web/e2e/serve.ts ${PORT}`, port: PORT, reuseExistingServer: false },
  projects: [
    { name: 'chromium' },
    // Only where they are installed: AYB_EVERY_BROWSER=1.
    ...(process.env['AYB_EVERY_BROWSER'] ? [{ name: 'firefox', use: { browserName: 'firefox' as const }, grep: /@anywhere/ }, { name: 'webkit', use: { browserName: 'webkit' as const }, grep: /@anywhere/ }] : []),
  ],
  use: {
    baseURL: `http://localhost:${PORT}/some/folder/`,
    locale: 'en-US',
    trace: 'retain-on-failure',
    // A Chromium that is already on the machine, instead of the one that Playwright downloads.
    ...(chromium ? { launchOptions: { executablePath: chromium } } : {}),
  },
});

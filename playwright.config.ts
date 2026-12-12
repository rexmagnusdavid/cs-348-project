// End-to-end tests: drive the real app in a browser (Chromium) against the real API + database.
// Run with `npm run test:e2e`. WARNING: this resets the database to the sample data first.
import { defineConfig, devices } from '@playwright/test';

const PORT = 3100; // its own port, so it doesn't clash with `npm run dev` (3001 / 5173)

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  // The tests share one database, so run them one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off', // `npx playwright test --trace on` to record a trace when debugging a failure
    contextOptions: { reducedMotion: 'reduce' }, // animations off, so tests don't wait on them
    ...devices['Desktop Chrome'],
    launchOptions: {
      // Optional: use a browser that's already installed (e.g. Arch's `chromium` package).
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    },
  },
  webServer: {
    // Build the client + server, then serve both from Express (like production).
    command: 'npm run build && npm start',
    url: `http://localhost:${PORT}/api/auth/me`,
    env: { PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

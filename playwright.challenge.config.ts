import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.CHALLENGE_BASE_URL || 'http://localhost:5174';

export default defineConfig({
  testDir: './e2e/challenge',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: process.env.CHALLENGE_BASE_URL ? undefined : {
    command: 'npm run dev:web',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'challenge-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'challenge-mobile', use: { ...devices['Pixel 7'] } },
  ],
});

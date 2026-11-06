import { defineConfig, devices } from '@playwright/test';

// Port 3001 is the docker frontend; point PLAYWRIGHT_BASE_URL at another dev server (e.g. a worktree's) to test that one.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3001';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'echo "Using external Docker Compose services"',
    url: baseURL,
    reuseExistingServer: true,
  },
});

import { defineConfig } from '@playwright/test';

// E2E tests mock every /api request (see e2e/). They must never reach a real backend.
export default defineConfig({
  testDir: './e2e',
  // The tests of one file side by side too: the slow ones, which play sound in real time, are all in one file.
  fullyParallel: true,
  // The sound is played and measured in real time: a busy computer is slow, not wrong.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: { baseURL: 'http://localhost:5181' },
  webServer: {
    // --bypass-lock: Vite refuses a second dev server per project; these tests must run beside `npm run dev`.
    command: 'npx vite --port 5181 --strictPort --bypass-lock',
    url: 'http://localhost:5181',
    reuseExistingServer: false,
  },
});

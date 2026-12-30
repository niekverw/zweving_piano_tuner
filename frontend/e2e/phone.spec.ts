import { test, expect, devices, type Page } from '@playwright/test';
import { centsOff, mockTune, play } from './mockSound';

// The engine of Safari, with touch. It is not iOS itself: no calls, lock screen, safe areas or bars that come and go.
test.use({ ...devices['iPhone 14'] });

const oneScreen = (page: Page) => page.evaluate(() => {
  const { scrollWidth, scrollHeight } = document.documentElement;
  const outside = [...document.querySelectorAll('.one-screen button')].map((b) => b.getBoundingClientRect())
    .filter((r) => r.width > 0 && (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight));
  return { wider: scrollWidth > innerWidth, higher: scrollHeight > innerHeight, outside: outside.length };
});
const FITS = { wider: false, higher: false, outside: 0 };

test('tuning on one screen: mark, choose a key; the mic comes back after it was taken away', async ({ page }) => {
  test.setTimeout(60_000);
  const state = await mockTune(page);
  // Counts what is asked of the phone, and takes the microphone away as a call does: without an event.
  await page.addInitScript(() => {
    const seen = Object.assign(window, { opened: [] as MediaStream[], locks: 0 });
    const open = MediaDevices.prototype.getUserMedia;
    MediaDevices.prototype.getUserMedia = async function (c) { const s = await open.call(this, c); seen.opened.push(s); return s; };
    const request = async () => { seen.locks++; return { released: false, release: async () => {} }; };
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  });
  const seen = () => page.evaluate(() => { const w = window as unknown as { opened: MediaStream[]; locks: number }; return { opened: w.opened.length, locks: w.locks }; });
  await page.goto('/pianos/1/tune?note=60');
  const verdict = page.getByRole('region', { name: 'The string being tuned' }).getByRole('status');
  await expect(verdict).toHaveText('Play C4', { timeout: 20_000 });
  const before = await seen();
  expect(before.locks).toBeGreaterThan(0);

  await page.evaluate(() => {
    (window as unknown as { opened: MediaStream[] }).opened.at(-1)!.getTracks().forEach((t) => t.stop());
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(async () => (await seen()).opened, { timeout: 10_000 }).toBe(before.opened + 1);
  await expect(verdict).toHaveText('Play C4', { timeout: 20_000 });

  // Mark tuned comes in the place of Start mic: a double tap there saves nothing.
  await page.getByRole('button', { name: /^More/ }).tap();
  await page.getByRole('button', { name: 'Stop mic' }).tap();
  await page.getByRole('button', { name: 'Close' }).tap();
  const start = (await page.getByRole('button', { name: 'Start mic' }).boundingBox())!;
  const [x, y] = [start.x + start.width / 2, start.y + start.height / 2];
  await page.touchscreen.tap(x, y);
  await expect(page.getByRole('button', { name: 'Mark tuned' })).toBeVisible();
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(500);
  expect(state.marks).toEqual({});

  await play(page, [centsOff(60, -9)]);
  await expect(verdict).toHaveText('RAISE', { timeout: 15_000 });
  // A pitch that still moves is not saved as a reading: let it settle. The large number then says it alone.
  await page.waitForTimeout(2000);
  await expect(page.getByText(/^Last steady reading/)).toHaveCount(0);
  expect(await oneScreen(page)).toEqual(FITS);
  await page.setViewportSize({ width: 667, height: 320 });
  expect(await oneScreen(page)).toEqual(FITS);
  await page.getByRole('button', { name: 'Mark tuned' }).tap();
  await expect.poll(() => state.marks['60/centre']?.cents).toBeCloseTo(-9, 0);

  await page.setViewportSize({ width: 360, height: 560 });
  await page.getByRole('button', { name: 'C4, choose another key' }).tap();
  await page.getByRole('button', { name: 'Higher' }).tap();
  await page.getByRole('button', { name: /^D5,/ }).tap();
  await expect(page.getByRole('button', { name: 'D5, choose another key' })).toBeVisible();
  expect(await oneScreen(page)).toEqual(FITS);
});

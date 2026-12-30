import { test, expect } from '@playwright/test';
import { mockApi, stretchRuns } from './mockApi';
import { fakeMic, mockNotes, strike, targetHz } from './mockSound';

test('a new piano: record the marked keys, calculate the curve and tune', async ({ page }) => {
  await fakeMic(page);
  const own = await mockApi(page);
  const recorded = () => Object.keys(own.statuses[1] ?? {}).map(Number);
  await mockNotes(page, recorded);
  await page.route(/\/1\/recordings\/upload\/\d+$/, (route) => {
    const midi = Number(route.request().url().split('/').pop());
    own.statuses[1] = { ...own.statuses[1], [midi]: 'done' };
    return route.fulfill({ json: { id: midi, midi_note: midi, updated_at: '2026-01-02T09:00:00' } });
  });
  await page.route(/\/1\/analysis\/tuning-run$/, (route) => {
    own.runs[1] = stretchRuns();
    return route.fulfill({ json: { ...(own.runs[1][1] as object), status: 'pending', deviations_json: null } });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'New piano' }).first().click();
  await page.getByLabel('Name').fill('Upright');
  await page.getByRole('dialog').getByRole('button', { name: /Create|Save/ }).click();
  await expect(page).toHaveURL(/\/pianos\/1\/record\?note=24/);
  await expect(page.getByText('0 of 12 marked keys recorded')).toBeVisible();
  const record = async (midi: number) => {
    await page.getByRole('button', { name: 'Start mic' }).click();
    await expect(page.getByText(/^Play /).first()).toBeVisible();
    // The first note can come before the app has heard how quiet the room is.
    await expect(async () => {
      await strike(page, targetHz(midi), 1.2);
      await expect(page.getByRole('button', { name: 'Stop early' })).toBeVisible({ timeout: 2000 });
    }).toPass();
    await expect.poll(() => recorded().includes(midi), { timeout: 20_000 }).toBe(true);
  };
  await record(24);
  await expect(page).toHaveURL(/note=29/);
  await expect(page.getByText('1 of 12 marked keys recorded')).toBeVisible();

  // The others as if recorded the same way, but for the last.
  own.statuses[1] = Object.fromEntries([24, 29, 36, 41, 48, 53, 60, 65, 72, 77, 84].map((m) => [m, 'done']));
  await page.goto('/pianos/1/record');
  await expect(page).toHaveURL(/note=89/);
  await record(89);
  // On to the lowest key without a recording; tuning stays possible.
  await expect(page).toHaveURL(/note=21/);
  await expect(page.getByText('You can tune now. More keys help, especially where copper strings change to steel.')).toBeVisible();
  await page.getByRole('button', { name: 'Go to Tune' }).click();
  await expect(page).toHaveURL(/\/pianos\/1\/tune/);
});

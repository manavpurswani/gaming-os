import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { calls, closeAll, focusedItem, openTv, press, reset } from './helpers';

test.beforeEach(async ({ request }) => reset(request));
test.afterEach(async ({ browser }) => closeAll(browser));

test('home opens on what you played last, and the arrow keys move like a controller', async ({ browser }) => {
  const tv = await openTv(browser);
  const continueRow = tv.locator('[data-row="continue"] [data-item]');
  await expect(continueRow.first()).toHaveAttribute('data-item', 'steam:3900010'); // Lantern Drift, 2 hours ago
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010');
  await expect(tv.getByText('Played today')).toBeVisible();
  await press(tv, 'ArrowRight');
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900090'); // Mossy Kingdom
  await expect(tv.getByRole('img', { name: 'Mossy Kingdom' })).toBeVisible(); // the hero shows its logo
  // Down into Games and back up: Continue remembers the tile we left.
  await press(tv, 'ArrowDown', 'ArrowRight', 'ArrowUp');
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900090');
});

test('opening a game shows that it is starting and asks Steam to run it', async ({ browser, request }) => {
  const tv = await openTv(browser);
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010');
  await press(tv, 'Enter');
  await expect(tv.getByRole('status').filter({ hasText: 'Opening Lantern Drift' })).toBeVisible();
  await expect.poll(async () => (await calls(request)).includes('steam steam://rungameid/3900010')).toBe(true);
  await press(tv, 'Escape');
  await expect(tv.getByText('Opening Lantern Drift')).toBeHidden();
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010'); // focus comes back to the tile
});

test('streaming opens in the browser full screen', async ({ browser, request }) => {
  const tv = await openTv(browser);
  await tv.locator('[data-item="service:netflix"]').focus();
  await press(tv, 'Enter');
  await expect(tv.getByText('It opens in a moment.')).toBeVisible();
  await expect.poll(async () => (await calls(request)).some((c) => c.includes('--app=https://www.netflix.com/browse') && c.includes('--kiosk'))).toBe(true);
});

test('YouTube opens its TV interface in the browser, and Settings suggests VacuumTube', async ({ browser, request }) => {
  const tv = await openTv(browser);
  await tv.locator('[data-item="service:youtube"]').first().focus();
  await press(tv, 'Enter');
  await expect.poll(async () => (await calls(request)).some((c) => c.includes('--app=https://www.youtube.com/tv') && c.includes('--user-agent='))).toBe(true);
  await press(tv, 'Escape', 'F1');
  await expect(tv.getByText(/install the free VacuumTube app from Flathub/)).toBeVisible();
});

test('with VacuumTube installed, the YouTube tile opens it instead', async ({ browser, request }) => {
  const tsv = join(process.env.COUCH_E2E_DIR!, 'flatpaks.tsv');
  const before = readFileSync(tsv, 'utf8');
  writeFileSync(tsv, before + 'rocks.shy.VacuumTube\tVacuumTube\n');
  try {
    await request.post('/api/rescan', { data: {} });
    const tv = await openTv(browser);
    await expect(tv.locator('[data-item="flatpak:rocks.shy.VacuumTube"]')).toHaveCount(0); // one YouTube tile, not two
    await tv.locator('[data-item="service:youtube"]').first().focus();
    await press(tv, 'Enter');
    await expect.poll(async () => (await calls(request)).at(-1)).toBe('flatpak run rocks.shy.VacuumTube');
    await press(tv, 'Escape', 'F1');
    await expect(tv.getByText(/install the free VacuumTube app/)).toHaveCount(0);
  } finally {
    writeFileSync(tsv, before);
    await request.post('/api/rescan', { data: {} });
  }
});

test('favourite with F, then hide from Options and bring it back from Settings', async ({ browser }) => {
  const tv = await openTv(browser);
  await tv.locator('[data-row="games"] [data-item="steam:3900030"]').focus(); // Tidebreaker
  await press(tv, 'f');
  await expect(tv.getByRole('status').filter({ hasText: 'Added to favourites' })).toBeVisible();
  await expect(tv.locator('[data-row="favourites"] [data-item="steam:3900030"]')).toBeVisible();

  await tv.locator('[data-row="games"] [data-item="steam:3900030"]').focus();
  await press(tv, 'o');
  const page = tv.getByRole('dialog', { name: 'Tidebreaker' }); // the game page
  await expect(page).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Remove from favourites' })).toBeVisible(); // it is a favourite already
  await press(tv, 'ArrowRight', 'ArrowRight', 'Enter'); // Hide from Couch
  await expect(tv.locator('[data-item="steam:3900030"]')).toHaveCount(0);
  await expect(tv.getByText('Tidebreaker is hidden')).toBeVisible();

  await press(tv, 'F1');
  await tv.getByRole('button', { name: 'Show: Tidebreaker' }).click();
  await press(tv, 'Escape');
  await expect(tv.locator('[data-row="games"] [data-item="steam:3900030"]')).toBeVisible();
});

test('bumpers or Page keys walk through the sections; the games grid filters by store', async ({ browser }) => {
  const tv = await openTv(browser);
  await press(tv, 'PageDown');
  await expect(tv.getByRole('button', { name: 'Games', exact: true })).toHaveAttribute('aria-current', 'page');
  await tv.locator('button[aria-pressed]', { hasText: 'RetroArch' }).click();
  await expect(tv.locator('[data-row="grid"] [data-item]')).toHaveCount(2);
  await expect(tv.locator('[data-row="grid"]').getByLabel('Pixel Knight, Handheld Homebrew')).toBeVisible();
  await press(tv, 'PageUp', 'PageUp');
  await expect(tv.getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('search finds owned games and explains where-to-watch needs a key', async ({ browser }) => {
  const tv = await openTv(browser);
  await press(tv, '/');
  const box = tv.getByRole('textbox', { name: 'Search' });
  await expect(box).toBeFocused();
  await box.fill('kettle crown');
  await expect(tv.locator('[data-row="search-owned"] [data-item="steam:3900040"]')).toBeVisible();
  await expect(tv.getByText('Add a free TMDB key in Settings')).toBeVisible();
  await box.fill('zzzz');
  await expect(tv.getByText('Nothing in your library matches “zzzz”.')).toBeVisible();
});

test('Spanish and larger text from Settings, with nothing cut off', async ({ browser }) => {
  const tv = await openTv(browser);
  await press(tv, 'F1');
  await tv.getByRole('radio', { name: 'Español' }).click();
  await expect(tv.getByRole('button', { name: 'Inicio' })).toBeVisible();
  await expect(tv.getByRole('radio', { name: 'Grande', exact: true })).toBeVisible();
  const before = await tv.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  await tv.getByRole('radio', { name: 'Muy grande' }).click();
  await expect.poll(() => tv.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeGreaterThan(before * 1.3);
  await press(tv, 'Escape');
  await expect(tv.getByText('Continuar')).toBeVisible();
  // At the largest size the header still fits on one line.
  const header = await tv.locator('header').boundingBox();
  expect(header!.height).toBeLessThan(200);
});

test('button hints follow the chosen controller', async ({ browser }) => {
  const tv = await openTv(browser);
  await expect(tv.locator('footer')).toContainText('Enter');
  await press(tv, 'F1');
  await tv.getByRole('radio', { name: 'PlayStation' }).click();
  await press(tv, 'Escape');
  await expect(tv.locator('footer')).toContainText('✕');
  await expect(tv.locator('footer')).toContainText('Options');
});

test('the power menu asks the system to sleep (and the TV follows over CEC)', async ({ browser, request }) => {
  const tv = await openTv(browser);
  await tv.getByRole('button', { name: 'Power' }).click();
  const dialog = tv.getByRole('dialog', { name: 'Power' });
  await expect(dialog.getByRole('button', { name: /Sleep/ })).toBeFocused();
  await press(tv, 'Enter');
  await expect.poll(async () => (await calls(request)).includes('systemctl suspend')).toBe(true);
});

test('after ten idle minutes the screen dims to a clock; a key wakes it without acting', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const tv = await ctx.newPage();
  await tv.clock.install();
  await tv.goto('/');
  await expect(tv.locator('[data-row="continue"] [data-item]').first()).toBeVisible();
  await tv.clock.fastForward('10:30');
  await expect(tv.locator('[data-idle]')).toBeVisible();
  const before = await focusedItem(tv);
  await press(tv, 'ArrowRight');
  await expect(tv.locator('[data-idle]')).toBeHidden();
  expect(await focusedItem(tv)).toBe(before);
});

test('profiles: a second profile brings the picker, each keeps its own favourites', async ({ browser, request }) => {
  await request.post('/api/profiles', { data: { action: 'add', name: 'Sam' } });
  const tv = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await tv.goto('/');
  await expect(tv.getByRole('heading', { name: 'Who’s playing?' })).toBeVisible();
  await tv.getByRole('button', { name: 'Sam' }).click();
  await expect(tv.getByRole('button', { name: 'Profile: Sam. Switch profile' })).toBeVisible();
  await expect(tv.locator('[data-row="favourites"]')).toHaveCount(0);
});

test('a simulated box never runs the real power commands', async ({ request }) => {
  const st = await (await request.get('/api/state')).json();
  expect(st.demo).toBe(true);
  expect((await calls(request)).every((c) => !c.startsWith('/'))).toBe(true);
});

test('the country for where-to-watch is picked with the controller, by name', async ({ browser, request }) => {
  const tv = await openTv(browser);
  await press(tv, 'F1');
  await tv.getByRole('button', { name: 'United States' }).click();
  const dlg = tv.getByRole('dialog', { name: 'Country for where to watch' });
  await expect(dlg.getByRole('radio', { name: 'United States' })).toHaveAttribute('aria-checked', 'true');
  await dlg.getByRole('radio', { name: 'Spain' }).focus();
  await press(tv, 'Enter');
  await expect.poll(async () => (await (await request.get('/api/state')).json()).settings.region).toBe('ES');
  await request.post('/api/settings', { data: { region: 'US' } });
});

test('the header fits at the largest text size on a 720p TV', async ({ browser, request }) => {
  await request.post('/api/settings', { data: { text_size: 1.4 } });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tv = await ctx.newPage();
  await tv.goto('/');
  await expect(tv.locator('[data-item]').first()).toBeVisible();
  const [scroll, client] = await tv.evaluate(() => { const h = document.querySelector('header')!; return [h.scrollWidth, h.clientWidth]; });
  expect(scroll).toBeLessThanOrEqual(client);
});

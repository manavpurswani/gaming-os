import { expect, test, type Page } from '@playwright/test';
import { closeAll, focusedItem, openTv, press, reset, TV } from './helpers';

// The focus engine (Tile.tsx) and the launch transition (Overlays.tsx, Launching).

test.beforeEach(async ({ request }) => reset(request));
test.afterEach(async ({ browser }) => closeAll(browser));

/** Scale and tilt of a tile, read from its computed transform. */
const pose = (page: Page, id: string) =>
  page.evaluate((id) => {
    const el = document.querySelector<HTMLElement>(`[data-item="${id}"]`)!;
    const m = new DOMMatrix(getComputedStyle(el).transform === 'none' ? '' : getComputedStyle(el).transform);
    return { scale: Math.round(Math.hypot(m.a, m.b, m.c) * 1000) / 1000, tilt: Math.round(Math.abs(m.m13) * 1000) / 1000 };
  }, id);

test('the focused tile lifts and settles flat; the one it left goes back down', async ({ browser }) => {
  const tv = await openTv(browser);
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010');
  await press(tv, 'ArrowRight');
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900090');
  await expect.poll(async () => (await pose(tv, 'steam:3900090')).scale).toBeGreaterThan(1.07);
  await expect.poll(async () => (await pose(tv, 'steam:3900090')).tilt).toBeLessThan(0.002); // the lean settles
  await expect.poll(async () => (await pose(tv, 'steam:3900010')).scale).toBeLessThan(1.005);
});

test('holding the d-pad moves focus at once, with nothing queued behind the animation', async ({ browser }) => {
  const tv = await openTv(browser);
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010');
  await tv.locator('[data-row="games"] [data-item]').first().focus();
  const ids = await tv.locator('[data-row="games"] [data-item]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.item));
  for (let i = 0; i < 8; i++) await tv.keyboard.press('ArrowRight');
  expect(await focusedItem(tv)).toBe(ids[8]); // read straight away: focus never waits for a spring
  // And the row keeps the focused tile on screen.
  await expect.poll(async () => {
    const b = await tv.locator(`[data-row="games"] [data-item="${ids[8]}"]`).boundingBox();
    return !!b && b.x >= 0 && b.x + b.width <= TV.width;
  }).toBe(true);
});

test('a row you move into comes to the top of the list, so the row above is out of the way', async ({ browser }) => {
  const tv = await openTv(browser);
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010');
  await press(tv, 'ArrowDown');
  await expect.poll(() =>
    tv.evaluate(() => {
      const main = document.querySelector('main')!.getBoundingClientRect();
      const shelf = document.activeElement!.closest('[data-shelf]')!.getBoundingClientRect();
      return Math.abs(shelf.top - main.top) < 24;
    }),
  ).toBe(true);
});

test('launching grows the tile into a full-screen hero, then says it is opening', async ({ browser }) => {
  const tv = await openTv(browser);
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010');
  await press(tv, 'Enter');
  const hero = tv.locator('[data-launch-hero]');
  await expect(hero).toBeVisible();
  await expect.poll(async () => {
    const b = await hero.boundingBox();
    return !!b && b.width >= TV.width - 2 && b.height >= TV.height - 2;
  }).toBe(true);
  await expect(tv.getByRole('status').filter({ hasText: 'Opening Lantern Drift' })).toBeVisible();
  await expect(tv.getByRole('button', { name: 'Close this' })).toBeFocused();
});

test('with reduced motion, focus and launch show their finished states straight away', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: TV, reducedMotion: 'reduce' });
  const tv = await ctx.newPage();
  await tv.goto('/');
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010');
  await press(tv, 'ArrowRight');
  await tv.evaluate(() => new Promise(requestAnimationFrame));
  expect((await pose(tv, 'steam:3900090')).scale).toBeGreaterThan(1.05);
  expect((await pose(tv, 'steam:3900090')).tilt).toBe(0);
  await press(tv, 'ArrowLeft', 'Enter'); // launch the game played last, so the order of Continue stays as it was
  await tv.evaluate(() => new Promise(requestAnimationFrame));
  const b = await tv.locator('[data-launch-hero]').boundingBox();
  expect(b && b.width >= TV.width - 2 && b.height >= TV.height - 2).toBe(true);
});

test('on a slow box, Up right after a sideways move still goes up a row, not to the tile still lifting', async ({ browser }) => {
  const tv = await openTv(browser);
  const cdp = await tv.context().newCDPSession(tv);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900010');
  await press(tv, 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowUp');
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900090');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
});

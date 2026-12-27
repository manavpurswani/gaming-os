import { expect, test, type Page } from '@playwright/test';
import { calls, closeAll, focusedItem, reset, TV } from './helpers';

test.beforeEach(async ({ request }) => reset(request));
test.afterEach(async ({ browser }) => closeAll(browser));

// A pretend controller for the browser's Gamepad API: window.__pad.buttons[i] = true presses button i.
const FAKE_PAD = () => {
  const pad = { id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  (window as unknown as { __pad: unknown }).__pad = pad;
  navigator.getGamepads = () => [pad as unknown as Gamepad];
};

// Hold a button for a few animation frames (Couch polls the pad once a frame), then let go.
async function tap(page: Page, button: number) {
  const frames = (n: number) => page.evaluate((k) => new Promise<void>((done) => { const step = (i: number) => (i ? requestAnimationFrame(() => step(i - 1)) : done()); step(k); }), n);
  await page.evaluate((b) => ((window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[b].pressed = true), button);
  await frames(4);
  await page.evaluate((b) => ((window as unknown as { __pad: { buttons: { pressed: boolean }[] } }).__pad.buttons[b].pressed = false), button);
  await frames(4);
}

test('a PlayStation controller: d-pad moves, bumpers change section, Cross opens, hints show its buttons', async ({ browser, request }) => {
  const ctx = await browser.newContext({ viewport: TV });
  await ctx.addInitScript(FAKE_PAD);
  const tv = await ctx.newPage();
  await tv.goto('/');
  await expect(tv.locator('[data-row="continue"] [data-item]').first()).toBeFocused();
  await tap(tv, 15); // d-pad right
  await expect.poll(() => focusedItem(tv)).toBe('steam:3900090');
  await expect(tv.locator('footer')).toContainText('✕'); // hints switched to PlayStation glyphs
  await tap(tv, 14); // d-pad left, back to Lantern Drift (opening it keeps the play order other tests expect)
  await tap(tv, 0); // Cross
  await expect(tv.getByRole('status')).toContainText('Lantern Drift');
  await expect.poll(async () => (await calls(request)).some((c) => c.includes('rungameid/3900010'))).toBe(true);
  await tap(tv, 1); // Circle closes the overlay
  await tap(tv, 5); // R1: next section
  await expect(tv.getByRole('button', { name: 'Games', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('the first controller press after the screen dims only wakes it', async ({ browser, request }) => {
  const ctx = await browser.newContext({ viewport: TV });
  await ctx.addInitScript(FAKE_PAD);
  const tv = await ctx.newPage();
  await tv.clock.install();
  await tv.goto('/');
  await expect(tv.locator('[data-row="continue"] [data-item]').first()).toBeFocused();
  await tv.clock.fastForward('10:30');
  await expect(tv.locator('[data-idle]')).toBeVisible();
  const before = (await calls(request)).length;
  await tap(tv, 0); // Cross would open the focused game
  await expect(tv.locator('[data-idle]')).toBeHidden();
  expect((await calls(request)).length).toBe(before);
  await expect(tv.getByRole('status')).toHaveCount(0);
});

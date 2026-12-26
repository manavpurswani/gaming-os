import { expect, test } from '@playwright/test';
import { closeAll, PARENT_PIN, press, reset, TV } from './helpers';

test.beforeEach(async ({ request }) => reset(request));
test.afterEach(async ({ browser }) => closeAll(browser));

test('a parent sets up a kid profile that shows only what they chose and needs the PIN to leave', async ({ browser, request }) => {
  await request.post('/api/profiles', { data: { action: 'add', name: 'Sam' } });
  const tv = await (await browser.newContext({ viewport: TV })).newPage();
  await tv.goto('/');
  await expect(tv.getByRole('heading', { name: 'Who’s playing?' })).toBeVisible();
  await tv.getByRole('button', { name: 'Player 1' }).click();

  // Settings > Profiles: make Sam a kid profile (first time asks for a new parent PIN, twice).
  await press(tv, 'F1');
  await tv.getByRole('switch', { name: 'Kid profile: Sam' }).click();
  const pinSet = (await (await request.get('/api/state')).json()).settings.parent_pin_set;
  if (!pinSet) {
    await expect(tv.getByRole('dialog', { name: 'Choose a 4-digit parent PIN' })).toBeVisible();
    await tv.keyboard.type(PARENT_PIN);
    await expect(tv.getByRole('dialog', { name: 'Enter the same PIN again' })).toBeVisible();
  } else {
    await expect(tv.getByRole('dialog', { name: 'Enter the parent PIN' })).toBeVisible();
  }
  await tv.keyboard.type(PARENT_PIN);
  await expect(tv.getByRole('switch', { name: 'Kid profile: Sam' })).toHaveAttribute('aria-checked', 'true');

  // Choose what Sam can open: one game.
  await tv.getByRole('button', { name: /Choose what Sam can open/ }).click();
  const chooser = tv.getByRole('dialog', { name: 'Choose what Sam can open' });
  await chooser.getByRole('button', { name: 'Mossy Kingdom' }).click();
  await chooser.getByRole('button', { name: 'Save' }).click();
  await expect(tv.getByRole('button', { name: /Choose what Sam can open \(1 chosen\)/ })).toBeVisible();

  // Switch to Sam: only Mossy Kingdom, no Settings, and Couch stays on Sam after a restart.
  await tv.getByRole('button', { name: /Switch profile/ }).click();
  await tv.getByRole('button', { name: 'Sam' }).click();
  await expect(tv.locator('main [data-item]').first()).toBeVisible();
  const ids = await tv.locator('main [data-item]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-item')))]);
  expect(ids).toEqual(['steam:3900090']);
  await expect(tv.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);
  await tv.reload();
  await expect(tv.getByRole('heading', { name: 'Who’s playing?' })).toHaveCount(0);
  await expect(tv.locator('main [data-item="steam:3900090"]').first()).toBeVisible();

  // A kid can't open other things even by asking the server directly.
  const sam = (await (await request.get('/api/state')).json()).settings.profiles.find((p: { name: string }) => p.name === 'Sam');
  expect((await request.post('/api/launch', { data: { id: 'steam:3900010', profile: sam.id } })).status()).toBe(403);

  // Leaving needs the parent PIN.
  await press(tv, 'F1');
  const pad = tv.getByRole('dialog', { name: 'Enter the parent PIN' });
  await expect(pad).toBeVisible();
  await tv.keyboard.type('1111');
  await expect(pad.getByRole('alert')).toHaveText('That isn’t the parent PIN.');
  await tv.keyboard.type(PARENT_PIN);
  await expect(tv.getByRole('heading', { name: 'Who’s playing?' })).toBeVisible();
});

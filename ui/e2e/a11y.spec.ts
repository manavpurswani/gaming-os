import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { closeAll, openPhone, openTv, pair, press, reset } from './helpers';

test.beforeEach(async ({ request }) => reset(request));
test.afterEach(async ({ browser }) => closeAll(browser));

// Serious and critical problems fail the build; the rest are listed in the test output.
async function scan(page: Page, name: string) {
  await page.waitForTimeout(350); // let entrance fades finish: axe measures contrast through opacity
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of res.violations) console.log(`[${name}] ${v.impact} ${v.id}: ${v.nodes.length} node(s) ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  expect(bad.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test('TV home', async ({ browser }) => {
  await scan(await openTv(browser), 'home');
});

test('TV settings and search', async ({ browser }) => {
  const tv = await openTv(browser);
  await press(tv, 'F1');
  await expect(tv.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await scan(tv, 'settings');
  await press(tv, 'Escape', '/');
  await tv.getByRole('textbox', { name: 'Search' }).fill('lantern');
  await scan(tv, 'search');
});

test('phone PIN screen and every remote mode', async ({ browser, request }) => {
  const phone = await openPhone(browser);
  await scan(phone, 'pin');
  await pair(phone, (await (await request.get('/api/state')).json()).pin);
  await expect(phone.getByText('Connected')).toBeVisible();
  for (const mode of ['Remote', 'Gamepad', 'Keyboard', 'Touchpad']) {
    await phone.getByRole('button', { name: mode, exact: true }).click();
    await scan(phone, mode);
  }
});

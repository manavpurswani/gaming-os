import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';

export const TV = { width: 1920, height: 1080 };
export const PHONE = { width: 390, height: 844 };
/** The parent PIN the kid-profile test sets (the simulated box starts with none). */
export const PARENT_PIN = '2468';

/** Settings back to defaults and profiles back to one, so tests don't leak into each other. */
export async function reset(request: APIRequestContext) {
  // A new PIN also forgets controller numbers kept for phones from the last test.
  await request.post('/api/settings', { data: { language: 'en', text_size: 1, button_labels: 'auto', idle_minutes: 10, hidden: [], new_pin: true } });
  const st = await (await request.get('/api/state')).json();
  for (const p of st.settings.profiles.slice(1)) await request.post('/api/profiles', { data: { action: 'delete', id: p.id, parent: PARENT_PIN } });
  const first = st.settings.profiles[0];
  for (const f of first.favorites ?? []) await request.post('/api/profiles', { data: { action: 'favorite', id: first.id, item: f } });
}

export async function openTv(browser: Browser) {
  const ctx = await browser.newContext({ viewport: TV });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('[data-row="continue"] [data-item]').first()).toBeVisible();
  return page;
}

export async function press(page: Page, ...keys: string[]) {
  for (const k of keys) await page.keyboard.press(k);
}

export const focusedItem = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-item]')?.dataset.item ?? null);

export async function calls(request: APIRequestContext): Promise<string[]> {
  return (await (await request.get('/api/sim')).json()).calls;
}

export async function simInput(request: APIRequestContext): Promise<Record<string, number[][]>> {
  return (await (await request.get('/api/sim')).json()).input;
}

/** A phone on the network: the sim treats requests with this header as not coming from the TV. */
export async function openPhone(browser: Browser, locale = 'en-US') {
  const ctx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true, locale, extraHTTPHeaders: { 'X-Couch-Sim-Phone': '1' } });
  const page = await ctx.newPage();
  await page.goto('/remote');
  return page;
}

export async function pair(phone: Page, pin: string) {
  for (const d of pin) await phone.getByRole('button', { name: d, exact: true }).click();
}

/** Close every page a test opened, so phones from one test don't keep a controller slot in the next. */
export async function closeAll(browser: Browser) {
  for (const c of browser.contexts()) await c.close();
}

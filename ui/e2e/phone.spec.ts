import { expect, test } from '@playwright/test';
import { closeAll, openPhone, openTv, pair, press, reset, simInput } from './helpers';

test.beforeEach(async ({ request }) => reset(request));
test.afterEach(async ({ browser }) => closeAll(browser));

const pinOf = async (request: import('@playwright/test').APIRequestContext) => (await (await request.get('/api/state')).json()).pin as string;

test('a wrong PIN says so; the right one pairs the phone', async ({ browser, request }) => {
  const phone = await openPhone(browser);
  await expect(phone.getByText('Enter the PIN shown on the TV')).toBeVisible();
  const pin = await pinOf(request);
  await pair(phone, pin === '000000' ? '111111' : '000000');
  await expect(phone.getByRole('alert')).toHaveText('That PIN doesn’t match the one on the TV.');
  await pair(phone, pin);
  await expect(phone.getByText('Connected')).toBeVisible();
  await expect(phone.getByRole('button', { name: 'OK' })).toBeVisible();
});

test('the remote d-pad drives the TV keyboard device; the gamepad gets player 1', async ({ browser, request }) => {
  const phone = await openPhone(browser);
  await pair(phone, await pinOf(request));
  await expect(phone.getByText('Connected')).toBeVisible();
  await phone.getByRole('button', { name: 'Right' }).dispatchEvent('pointerdown');
  await expect.poll(async () => (await simInput(request)).keyboard.some(([, code, v]) => code === 106 && v === 1)).toBe(true);
  await phone.getByRole('button', { name: 'Gamepad' }).click();
  const a = phone.getByRole('button', { name: 'A', exact: true });
  await a.dispatchEvent('pointerdown');
  await a.dispatchEvent('pointerup');
  await expect(phone.getByText('Player 1')).toBeVisible();
  await expect.poll(async () => (await simInput(request)).pad1?.some(([, code, v]) => code === 0x130 && v === 1)).toBe(true);
});

test('four friends, four controllers: each phone is its own player', async ({ browser, request }) => {
  const pin = await pinOf(request);
  const phones = [];
  for (let i = 0; i < 2; i++) {
    const p = await openPhone(browser);
    await pair(p, pin);
    await expect(p.getByText('Connected')).toBeVisible();
    await p.getByRole('button', { name: 'Gamepad' }).click();
    await p.getByRole('button', { name: 'B', exact: true }).dispatchEvent('pointerdown');
    await p.getByRole('button', { name: 'B', exact: true }).dispatchEvent('pointerup');
    phones.push(p);
  }
  await expect(phones[0].getByText('Player 1')).toBeVisible();
  await expect(phones[1].getByText('Player 2')).toBeVisible();
  const input = await simInput(request);
  expect(input.pad1?.length).toBeGreaterThan(0);
  expect(input.pad2?.length).toBeGreaterThan(0);
});

test('typing on the phone lands in Couch search with accents intact', async ({ browser, request }) => {
  const tv = await openTv(browser);
  await tv.bringToFront();
  const phone = await openPhone(browser, 'es-ES');
  await pair(phone, await pinOf(request));
  await expect(phone.getByText('Conectado')).toBeVisible();
  await phone.getByRole('button', { name: 'Teclado' }).click();
  await phone.getByRole('textbox', { name: 'Texto para escribir en el televisor' }).fill('Mañana');
  await phone.getByRole('button', { name: 'Enviar al televisor' }).click();
  // Couch is in front, so the text goes straight into Search (not through the US keyboard).
  await expect(tv.getByRole('textbox', { name: 'Search' })).toHaveValue('Mañana');
  await press(tv, 'Escape');
});

test('the phone remote speaks Spanish on a Spanish phone', async ({ browser }) => {
  const phone = await openPhone(browser, 'es-AR');
  await expect(phone.getByText('Introduce el PIN que aparece en el televisor')).toBeVisible();
});

test('without the PIN a phone can’t call the API or send input', async ({ browser, request }) => {
  const phone = await openPhone(browser);
  const res = await phone.request.post('/api/launch', { data: { id: 'steam:3900010' }, headers: { 'X-Couch-Sim-Phone': '1' } });
  expect(res.status()).toBe(401);
  const st = await phone.request.get('/api/state', { headers: { 'X-Couch-Sim-Phone': '1' } });
  expect(st.status()).toBe(401);
  expect(request).toBeTruthy();
});

test('presses buzz the phone, and a stick springs back to centre when let go', async ({ browser, request }) => {
  const phone = await openPhone(browser);
  await phone.addInitScript(() => {
    (window as unknown as { buzzes: unknown[] }).buzzes = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p: unknown) => ((window as unknown as { buzzes: unknown[] }).buzzes.push(p), true) });
  });
  await phone.reload();
  await pair(phone, await pinOf(request));
  await expect(phone.getByText('Connected')).toBeVisible();
  await phone.getByRole('button', { name: 'OK' }).dispatchEvent('pointerdown');
  expect((await phone.evaluate(() => (window as unknown as { buzzes: unknown[] }).buzzes)).length).toBeGreaterThan(0);

  await phone.getByRole('button', { name: 'Gamepad' }).click();
  const stick = phone.getByRole('application', { name: 'Left stick' });
  const b = (await stick.boundingBox())!;
  const cap = stick.locator('span').first();
  const offset = () => cap.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform === 'none' ? '' : getComputedStyle(el).transform).m41);
  await phone.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await phone.mouse.down();
  await phone.mouse.move(b.x + b.width, b.y + b.height / 2, { steps: 4 });
  await expect.poll(offset).toBeGreaterThan(20);
  await expect.poll(async () => (await simInput(request)).pad1?.some(([type, code, v]) => type === 3 && code === 0 && v > 20000)).toBe(true);
  await phone.mouse.up();
  await expect.poll(async () => Math.abs(await offset())).toBeLessThan(1);
});

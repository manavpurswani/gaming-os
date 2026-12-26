import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// End-to-end tests drive the built UI against a simulated box (python3 -m couchd sim).
// The TV is a 1920x1080 screen driven by keyboard as a controller; the phone is 390x844.
const port = Number(process.env.COUCH_E2E_PORT ?? 4451);
const world = process.env.COUCH_E2E_DIR ?? mkdtempSync(join(tmpdir(), 'couch-e2e-'));
process.env.COUCH_E2E_DIR = world;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: `${process.env.PYTHON ?? 'python3'} -m couchd sim --port ${port} --dir "${world}" --fresh`,
    cwd: '..',
    url: `http://127.0.0.1:${port}/api/state`,
    reuseExistingServer: false,
    timeout: 20_000,
  },
});

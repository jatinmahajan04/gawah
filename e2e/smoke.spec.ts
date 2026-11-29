import { expect, test } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { app } from './helpers';

const ROOT = join(import.meta.dirname, '..');

function files(dir: string, exts: RegExp): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p, exts));
    else if (exts.test(name)) out.push(p);
  }
  return out;
}

test('loads without debug or keys: no errors, start overlay, mic, tabs work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });

  await page.goto('/');
  await expect(page).toHaveTitle(/गवाह|Gawah/);
  await expect(page.getByTestId('start')).toBeVisible();
  await expect(page.getByTestId('debug-panel')).toHaveCount(0);
  expect(await page.evaluate(() => 'gawahDebug' in window)).toBe(false);

  await page.getByTestId('start').click();
  await expect(page.getByTestId('start')).toHaveCount(0);
  await expect(app(page)).toHaveAttribute('data-flow', 'complaint');
  await expect(page.getByTestId('mic')).toBeVisible();
  for (const id of ['nav-home', 'nav-complaints', 'nav-calls']) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId('caption')).toContainText('नमस्ते, मैं गवाह हूँ।');

  // Tapping the mic while Gawah speaks interrupts her and starts listening.
  await expect(app(page)).toHaveAttribute('data-speaking', 'true');
  await page.getByTestId('mic').click();
  await expect(app(page)).toHaveAttribute('data-speaking', 'false');
  await expect(app(page)).toHaveAttribute('data-listening', 'true');
  await expect(page.getByTestId('mic')).toHaveAttribute('data-mode', 'listening');

  await page.getByTestId('nav-complaints').click();
  await expect(app(page)).toHaveAttribute('data-flow', 'list');
  await expect(page.getByText('अभी कोई शिकायत नहीं है।')).toBeVisible();

  await page.getByTestId('nav-calls').click();
  await expect(app(page)).toHaveAttribute('data-flow', 'call');
  for (const sc of ['A', 'B', 'C']) await expect(page.getByTestId(`call-${sc}`)).toBeVisible();

  await page.getByTestId('nav-ask').click();
  await expect(app(page)).toHaveAttribute('data-flow', 'ask');

  await page.getByTestId('nav-settings').click();
  await expect(app(page)).toHaveAttribute('data-flow', 'settings');
  await expect(page.getByTestId('settings-key')).toHaveValue('');
  await page.getByTestId('nav-back').click();
  await expect(app(page)).toHaveAttribute('data-flow', 'home');

  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).not.toContain('gawah:llmKey');
  const values = await page.evaluate(() => Object.values(localStorage).join('\n'));
  expect(values).not.toContain('sk-ant');

  expect(errors).toEqual([]);
});

test('no API key in the source or the built bundle (run after npm run build)', () => {
  const offenders: string[] = [];
  const scan = [join(ROOT, 'src'), join(ROOT, 'index.html'), join(ROOT, 'public')];
  if (existsSync(join(ROOT, 'dist'))) scan.push(join(ROOT, 'dist'));
  for (const target of scan) {
    const list = statSync(target).isDirectory() ? files(target, /\.(ts|tsx|js|mjs|html|json|css|svg|map)$/) : [target];
    for (const f of list) {
      const text = readFileSync(f, 'utf8');
      // No key, and not even the key prefix, anywhere in what ships.
      if (text.includes('sk-ant')) offenders.push(f);
    }
  }
  expect(offenders).toEqual([]);
});

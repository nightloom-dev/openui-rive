import fs from 'node:fs';
import { expect, test } from '@playwright/test';

// AC-22, report page (playground/report): the numbers equal those of tests/conformance/report.json (counted here, not by the page).
type Lv = { areas: Record<string, { passed: number; total: number }>; failed: string[]; passed: number; total: number };
type R = Lv & { l2?: Lv };
const r = JSON.parse(fs.readFileSync(new URL('../tests/conformance/report.json', import.meta.url), 'utf8')) as R;
const areas = Object.values(r.areas);
const sum = (k: 'passed' | 'total', a = areas) => a.reduce((n, x) => n + x[k], 0);
const l2Areas = Object.values(r.l2?.areas ?? {});

test('report: L1 and L2 as in report.json, no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/playground/report/index.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await expect(page.getByTestId('l1')).toHaveText(`L1 ${sum('passed')}/${sum('total')}`);
  expect(r.l2).toBeDefined();
  expect(sum('passed', l2Areas)).toBe(r.l2!.passed); // the file agrees with itself, then the page agrees with the file
  expect(sum('total', l2Areas)).toBe(r.l2!.total);
  await expect(page.getByTestId('l2')).toHaveText(`L2 ${sum('passed', l2Areas)}/${sum('total', l2Areas)}`);
  await expect(page.getByTestId('l2-groups').locator('tbody tr')).toHaveCount(l2Areas.length);
  await expect(page.getByTestId('groups').locator('tbody tr')).toHaveCount(areas.length);
  await expect(page.getByTestId('failed').locator('li')).toContainText(r.failed.length || r.l2!.failed.length ? [...r.failed.map((f) => `L1 ${f}`), ...r.l2!.failed.map((f) => `L2 ${f}`)] : ['none']); // by id: a known failure gets a '(known: …)' suffix
  expect(errors).toEqual([]);
});

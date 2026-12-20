// The built-in default kit chunk carries Blueprint (ADR-0015, UPGRADE_PLAN 4.5.2): riv and metrics of the same kit.
// Source check: the `?inline` import needs the Vite asset config, which unit tests do not load (the chunk is built by pack-check).
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('src/kit-default.ts inlines kits/blueprint.riv with its metrics', () => {
  const src = readFileSync('src/kit-default.ts', 'utf8');
  expect(src).toMatch(/from '\.\.\/kits\/blueprint\.riv\?inline'/);
  expect(src).toMatch(/from '\.\.\/kits\/blueprint\.metrics\.json'/);
});

test('mount rejects a built-in kit name other than blueprint', async () => {
  const { mount } = await import('../../src/web');
  await expect(mount({} as HTMLCanvasElement, { kit: 'editorial', rive: {} as never })).rejects.toThrow(/only "blueprint"/);
});

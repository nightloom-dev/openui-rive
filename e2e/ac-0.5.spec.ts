import { expect, test } from '@playwright/test';
import { openProbe, run } from './probe.ts';

// AC-0.5: Rive probes S3, S4, S5 and the structure of a .riv.
test.describe('AC-0.5', () => {
  test.setTimeout(120_000);

  test('S3: Layouts artboard fills rects of three sizes', async ({ page }, testInfo) => {
    await openProbe(page);
    const r = await run<{ sizes: { rect: number[]; artboard: number[]; cornersOpaque: boolean; outsideClear: boolean; barRows: { rows: number }; barFullWidth: boolean }[] }>(page, 's3');
    await testInfo.attach('s3-layouts', { body: await page.screenshot(), contentType: 'image/png' });
    expect(r.sizes).toHaveLength(3);
    for (const s of r.sizes) {
      expect(s.artboard).toEqual(s.rect); // artboard size follows the rect
      expect(s.cornersOpaque).toBe(true); // no gaps at the corners
      expect(s.outsideClear).toBe(true); // nothing drawn outside the rect
      expect(s.barFullWidth).toBe(true); // the bottom bar spans the new width
      expect(s.barRows.rows).toBe(20); // and keeps its height: layout, not a scaled bitmap
    }
  });

  test('S4: text height is not readable from the artboard; rendered height follows width and length', async ({ page }) => {
    await openProbe(page);
    const r = await run<{ w: number; text: string; artboardH: number; boundsH: number; pixelH: number; canvasLines: number }[]>(page, 's4');
    const at = (w: number, text: string) => r.find((x) => x.w === w && x.text === text)!;
    // Decision input for ADR-0004: artboard height and bounds just echo the rect, so measure() needs the fallback.
    for (const x of r) {
      expect(x.artboardH).toBe(280);
      expect(x.boundsH).toBe(280);
    }
    expect(at(200, 'long').pixelH).toBeGreaterThan(at(400, 'long').pixelH);
    expect(at(400, 'long').pixelH).toBeGreaterThan(at(400, 'short').pixelH);
    expect(at(200, 'long').canvasLines).toBeGreaterThan(at(400, 'long').canvasLines);
    expect(at(400, 'long').canvasLines).toBeGreaterThan(at(400, 'short').canvasLines);
  });

  test('S5: pointer in the advanced API sets a VM hover boolean', async ({ page }) => {
    await openProbe(page);
    const vm = await run<{ isHoveredBefore: boolean; isHoveredAfterPointer: boolean }>(page, 's5Vm');
    expect(vm.isHoveredBefore).toBe(false);
    expect(vm.isHoveredAfterPointer).toBe(true);
  });

  test('structure of a .riv is readable: artboards, state machines, view models, enums', async ({ page }) => {
    await openProbe(page);
    const d = await run<{ artboards: { name: string; stateMachines: string[]; viewModel: string | null }[]; viewModels: { name: string; props: string[]; instances: string[] }[]; enums: { name: string; values: string[] }[] }>(page, 'describe', 'person_databinding_test.riv');
    expect(d.artboards[0]).toMatchObject({ name: 'Artboard', stateMachines: ['State Machine 1'], viewModel: 'PersonViewModel' });
    expect(d.viewModels.map((v) => v.name)).toEqual(['PersonViewModel', 'DrinkViewModel']);
    expect(d.viewModels[0]!.props).toContain('favColor:color');
    expect(d.viewModels[0]!.instances).toEqual(['Steve', 'Jane']);
    expect(d.enums.find((e) => e.name === 'Country')?.values).toEqual(['japan', 'usa', 'canada']);
  });
});

import { expect, test } from '@playwright/test';

const IDLE = '#3b6cf6';
const HOVER = '#e8590c';

// AC-0.5 (spike openui_rive-ejy.11): playground/probe/gen/button.riv is written by kits/kitgen, not by the editor.
// It loads in @rive-app/webgl2-advanced, draws, and its Layouts, data binds, view models (local and global Tokens),
// state machine transitions on VM values and pointer listeners all change the frame.
test('AC-0.5 kitgen: generated Button.riv loads, draws and reacts to its view model', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/playground/probe/gen/');
  const r = await page.evaluate(async () => {
    const g = await window.gen;
    return {
      structure: g.structure,
      first: g.first,
      hover: g.setHover(true),
      unhover: g.setHover(false),
      variant: g.setVariant('danger'),
      big: g.resize(400, 120),
      square: g.setRadius(0),
      round: g.setRadius(12),
      entering: g.fireEnter(5),
      entered: g.settle(),
      pointerIn: g.pointerMove(200, 60),
      hoverIn: g.hover(),
      pointerOut: g.pointerMove(-50, -50),
      hoverOut: g.hover(),
      label: g.setLabel('A much longer label'),
    };
  });
  expect(errors).toEqual([]);
  expect(r.structure).toEqual({
    artboard: 'Button',
    stateMachine: 'SM',
    viewModel: 'ButtonVM',
    vmProperties: [
      { name: 'hover', type: 'boolean' },
      { name: 'pressed', type: 'boolean' },
      { name: 'focused', type: 'boolean' },
      { name: 'disabled', type: 'boolean' },
      { name: 'label', type: 'string' },
      { name: 'variant', type: 'enumType', enumName: 'ButtonVariant' },
      { name: 'enter', type: 'trigger' },
      { name: 'exit', type: 'trigger' },
    ],
    enums: [{ name: 'ButtonVariant', values: ['primary', 'secondary', 'tertiary', 'danger'] }],
    globals: ['Tokens'],
    tokens: 12,
  });
  // 200x60 rounded rect on a 400x120 canvas, idle color (kits/kitgen/button.ts IDLE, HOVER).
  expect(r.first.painted).toBeGreaterThan(11_000);
  expect(r.first.painted).toBeLessThan(12_000);
  expect(r.first.edge).toBe(IDLE);
  // VM boolean -> SM transition -> the hover color over the same area, and back.
  expect(r.hover.edge).toBe(HOVER);
  expect(r.hover.painted).toBe(r.first.painted);
  expect(r.unhover.edge).toBe(IDLE);
  expect(r.unhover.hash).toBe(r.first.hash);
  expect(r.variant).toBe('danger');
  // Fit.layout: the artboard takes the host rect and the layout fills it.
  expect(r.big.painted).toBeGreaterThan(47_000);
  // Global Tokens.radius is bound to the corner radius.
  expect(r.square.painted).toBe(400 * 120);
  expect(r.round.hash).toBe(r.big.hash);
  // Trigger `enter` plays the fade-in, then the SM returns to idle.
  expect(r.entering.hash).not.toBe(r.big.hash);
  expect(r.entered.hash).toBe(r.big.hash);
  // Pointer listeners on the background write `hover` to the VM.
  expect(r.hoverIn).toBe(true);
  expect(r.pointerIn.edge).toBe(HOVER);
  expect(r.pointerIn.painted).toBe(r.big.painted);
  expect(r.hoverOut).toBe(false);
  expect(r.pointerOut.edge).toBe(IDLE);
  expect(r.pointerOut.hash).toBe(r.big.hash);
  // `label` is bound to the text run.
  expect(r.label.hash).not.toBe(r.big.hash);
});

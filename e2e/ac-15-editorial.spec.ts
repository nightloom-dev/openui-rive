import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseKitMd, TOKEN_FIELDS } from '../kits/kit-lint.ts';
import type { Metrics } from '../kits/kitgen/metrics.ts';

// AC-15 (K1 openui_rive-l9z.20, K2 openui_rive-l9z.21): kits/editorial-wip.riv, written by kits/kitgen, holds the 10
// simple and the 7 interactive primitives with the view models of KIT.md. In @rive-app/webgl2-advanced each artboard
// draws at the rect the host sets, changes its frame when a VM prop changes, fades in on `enter` and out on `exit`;
// the interactive ones also draw hover, pressed, focused and disabled, and their pointer listeners set hover and
// pressed through the state machine.
const kit = parseKitMd(readFileSync(new URL('../kits/KIT.md', import.meta.url), 'utf8'));
const metrics = JSON.parse(readFileSync(new URL('../kits/editorial-wip.metrics.json', import.meta.url), 'utf8')) as Metrics;

// [artboard, rect w, h, prop, new value]
const CASES: [string, number, number, string, string | number | boolean][] = [
  ['Surface', 240, 160, 'variant', 'inset'],
  ['Text', 240, 24, 'style', 'h1'],
  ['Divider', 240, 1, 'tone', 'accent'],
  ['Tag', 64, 24, 'tone', 'positive'],
  ['Progress', 240, 8, 'value', 0.9],
  ['Bar', 24, 120, 'tone', 'negative'],
  ['Dot', 12, 12, 'tone', 'warning'],
  ['Segment', 120, 4, 'tone', 'accent'],
  ['Scrim', 240, 160, 'tone', 'accent'],
  ['Fallback', 240, 40, 'text', 'MysteryWidget'],
  ['Button', 120, 40, 'variant', 'danger'],
  ['Input', 240, 40, 'text', 'Hello'],
  ['Toggle', 160, 28, 'checked', true],
  ['Slider', 240, 48, 'value', 0.9],
  ['Select', 200, 40, 'open', true],
  ['MenuItem', 200, 36, 'selected', true],
  ['Tab', 96, 40, 'active', true],
];
const STATES = ['hover', 'pressed', 'focused', 'disabled'];
// [artboard, rect w, h, changes]: every KIT.md prop but Input.caret (own test) and every enum value, then the states.
const INTERACTIVE: [string, number, number, [string, string | number | boolean][]][] = [
  ['Button', 120, 40, [['label', 'Send'], ['variant', 'secondary'], ['variant', 'tertiary'], ['variant', 'danger']]],
  ['Input', 240, 64, [['text', 'Hello'], ['placeholder', 'Search'], ['invalid', true], ['multiline', true]]],
  ['Toggle', 160, 28, [['label', 'Notify'], ['checked', true], ['kind', 'radio'], ['kind', 'switch']]],
  ['Slider', 240, 48, [['label', 'Volume'], ['value', 0.9]]],
  ['Select', 200, 40, [['label', 'Country'], ['open', true]]],
  ['MenuItem', 200, 36, [['label', 'Settings'], ['selected', true]]],
  ['Tab', 96, 40, [['label', 'Home'], ['active', true]]],
];

test.setTimeout(60_000);

async function load(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/playground/probe/gen/kit.html');
  return errors;
}

test('AC-15 kitgen: the Editorial file holds the KIT.md view models, enums and Tokens', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async (names) => {
    const k = await window.kit;
    return { names: k.names, enums: k.enums, globals: k.globals, tokens: k.tokens,
      artboards: names.map((n) => k.open(n, 100, 100).structure) };
  }, CASES.map(([name]) => name));
  expect(errors).toEqual([]);
  expect(r.names).toEqual(CASES.map(([name]) => name));
  expect(r.globals).toEqual(['Tokens']);
  expect(r.tokens).toEqual(TOKEN_FIELDS);
  const enumValues = Object.fromEntries(r.enums.map((e) => [e.name, e.values]));
  r.artboards.forEach((structure, i) => {
    const name = CASES[i]![0];
    const spec = kit[name]!;
    expect(structure.viewModel).toBe(`${name}VM`);
    expect(structure.stateMachine).toBe('SM');
    const props = Object.fromEntries(structure.props.map((p) => [p.name, p.type === 'enumType' ? 'enum' : p.type]));
    const states = spec.interactive ? Object.fromEntries(STATES.map((b) => [b, 'boolean'])) : {};
    expect(props, name).toEqual({ ...spec.props, ...states, enter: 'trigger', exit: 'trigger' });
    for (const p of structure.props.filter((x) => x.type === 'enumType')) {
      expect(enumValues[p.enumName!], `${name}.${p.name}`).toEqual(spec.enums[p.name]);
    }
  });
});

test('AC-15 kitgen: each Editorial artboard draws, reacts to a VM prop, enters and exits', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async (cases) => {
    const k = await window.kit;
    return cases.map(([name, w, h, prop, value]) => {
      const a = k.open(name, w, h);
      const first = a.settle();
      const changed = a.set(prop, value);
      const entering = a.fire('enter', 6);
      const entered = a.settle();
      a.fire('exit', 1);
      return { first, changed, entering, entered, exited: a.settle() };
    });
  }, CASES);
  expect(errors).toEqual([]);
  r.forEach((f, i) => {
    const [name, w, h] = CASES[i]!;
    expect(f.first.painted, name).toBeGreaterThan(0);
    // Never more than the rect plus a 1 px antialiased edge (the Fit.layout rect is the host's).
    expect(f.first.painted, name).toBeLessThanOrEqual((w + 2) * (h + 2));
    expect(f.changed.hash, name).not.toBe(f.first.hash);
    expect(f.entering.hash, name).not.toBe(f.changed.hash);
    expect(f.entered.hash, name).toBe(f.changed.hash);
    expect(f.exited.painted, name).toBe(0);
  });
});

test('AC-15 kitgen: Text hugs its height, Surface clear and Tokens.radius, Bar axis', async ({ page }) => {
  const errors = await load(page);
  const long = 'The quick brown fox jumps over the lazy dog';
  const r = await page.evaluate(async (text) => {
    const k = await window.kit;
    const t = k.open('Text', 120, 24);
    t.settle();
    const one = t.size().h;
    const narrowFrame = t.set('text', text);
    const narrow = t.size().h;
    const wideFrame = t.resize(400);
    const wide = t.size().h;
    t.set('style', 'h1');
    const h1 = t.size().h;
    const s = k.open('Surface', 240, 160);
    const card = s.settle();
    const square = s.token('radius', 0);
    const clear = s.set('variant', 'clear');
    const v = k.open('Bar', 24, 120);
    const vertical = v.settle();
    const vGrowing = v.fire('enter', 6);
    const turned = v.set('horizontal', true);
    const h = k.open('Bar', 120, 24);
    const horizontal = h.set('horizontal', true);
    const hGrowing = h.fire('enter', 6);
    return { one, narrow, wide, h1, narrowFrame, wideFrame, card, square, clear, vertical, vGrowing, turned,
      horizontal, hGrowing };
  }, long);
  expect(errors).toEqual([]);
  // Height = firstLine + (lines - 1) * lineHeight (metrics.ts): one line, four at 120 px, one at 400 px, h1 two.
  const { body, h1 } = metrics.styles;
  expect(r.one).toBeCloseTo(body!.firstLine, 1);
  expect(r.narrow).toBeCloseTo(body!.firstLine + 3 * body!.lineHeight, 1);
  expect(r.wide).toBeCloseTo(body!.firstLine, 1);
  expect(r.h1).toBeCloseTo(h1!.firstLine + h1!.lineHeight, 1);
  // The drawn text wraps too: all glyphs show at 120 px (the artboard clips a line that runs past its width).
  expect(r.narrowFrame.painted).toBeGreaterThan(0.9 * r.wideFrame.painted);
  // Tokens.radius rounds the Surface corners; `clear` draws nothing.
  expect(r.square.painted).toBe(240 * 160);
  expect(r.square.hash).not.toBe(r.card.hash);
  expect(r.clear.painted).toBe(0);
  // `horizontal` moves the rounded end in the same rect.
  expect(r.turned.hash).not.toBe(r.vertical.hash);
  // On enter the bar grows from its base along its own axis: up from a fixed bottom edge when vertical, right from a
  // fixed left edge when horizontal; the other axis is full from the first frame.
  const bottom = (b: { y: number; h: number }) => b.y + b.h;
  expect(r.vGrowing.box.h).toBeLessThan(r.vertical.box.h);
  expect(bottom(r.vGrowing.box)).toBe(bottom(r.vertical.box));
  expect([r.vGrowing.box.x, r.vGrowing.box.w]).toEqual([r.vertical.box.x, r.vertical.box.w]);
  expect(r.hGrowing.box.w).toBeLessThan(r.horizontal.box.w);
  expect(r.hGrowing.box.x).toBe(r.horizontal.box.x);
  expect([r.hGrowing.box.y, r.hGrowing.box.h]).toEqual([r.horizontal.box.y, r.horizontal.box.h]);
});

test('AC-15 kitgen: every VM prop and state of each interactive artboard changes its frame', async ({ page }) => {
  for (const [name, , , changes] of INTERACTIVE) {
    const covered = new Set([...changes.map(([prop]) => prop), ...(name === 'Input' ? ['caret'] : [])]);
    expect([...covered].sort(), name).toEqual(Object.keys(kit[name]!.props).sort());
  }
  const errors = await load(page);
  const r = await page.evaluate(async ([cases, states]) => {
    const k = await window.kit;
    return cases.map(([name, w, h, changes]) => {
      const a = k.open(name, w, h);
      const idle = a.settle();
      // Each change from the default, then the default again.
      return [...changes, ...states.map((s): [string, boolean] => [s, true])].map(([prop, value]) => {
        const before = a.get(prop);
        const changed = a.set(prop, value).hash;
        const back = a.set(prop, before).hash;
        return { prop: `${name}.${prop}=${value}`, idle: idle.hash, changed, back };
      });
    }).flat();
  }, [INTERACTIVE, STATES] as const);
  expect(errors).toEqual([]);
  for (const c of r) {
    expect(c.changed, c.prop).not.toBe(c.idle);
    expect(c.back, c.prop).toBe(c.idle);
  }
});

test('AC-15 kitgen: Input caret moves only while focused, Slider value is clamped, Toggle switch slides', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async () => {
    const k = await window.kit;
    const i = k.open('Input', 240, 40);
    i.set('text', 'Hello');
    const blurred = i.settle();
    const hint = i.set('placeholder', 'Search'); // text is not empty: the placeholder stays hidden
    const blurredMoved = i.set('caret', 3);
    const focused = i.set('focused', true);
    const moved = i.set('caret', 5);
    i.set('text', '');
    const emptyA = i.settle();
    const emptyB = i.set('placeholder', 'Find'); // text is empty: the placeholder shows
    const s = k.open('Slider', 240, 48);
    const full = s.set('value', 1);
    const over = s.set('value', 1.7);
    const empty = s.set('value', 0);
    const under = s.set('value', -1);
    const t = k.open('Toggle', 160, 28);
    t.set('kind', 'switch');
    const off = t.settle();
    const on = t.set('checked', true);
    return { blurred, hint, blurredMoved, focused, moved, emptyA, emptyB, full, over, empty, under, off, on };
  });
  expect(errors).toEqual([]);
  expect(r.hint.hash).toBe(r.blurred.hash);
  expect(r.emptyB.hash).not.toBe(r.emptyA.hash);
  expect(r.blurredMoved.hash).toBe(r.blurred.hash);
  expect(r.focused.hash).not.toBe(r.blurred.hash);
  expect(r.moved.hash).not.toBe(r.focused.hash);
  expect(r.over.hash).toBe(r.full.hash);
  expect(r.under.hash).toBe(r.empty.hash);
  expect(r.full.hash).not.toBe(r.empty.hash);
  // The knob and the accent track: painted area stays, the frame changes.
  expect(r.on.box).toEqual(r.off.box);
  expect(r.on.hash).not.toBe(r.off.hash);
});

test('AC-15 kitgen: a pointer over each interactive artboard sets hover and pressed through its listeners', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async (cases) => {
    const k = await window.kit;
    return cases.map(([name, w, h]) => {
      const a = k.open(name, w, h);
      // Fallback path: the host writes the VM booleans.
      const idle = a.settle();
      const vmHover = a.set('hover', true);
      const vmPressed = a.set('pressed', true);
      a.set('pressed', false);
      a.set('hover', false);
      // Main path (SPEC §6.2): pointer events into the SM, in artboard coordinates.
      const over = a.pointer('pointerMove', w / 2, h / 2);
      const hoverOver = a.get('hover');
      const down = a.pointer('pointerDown', w / 2, h / 2);
      const pressedDown = a.get('pressed');
      const up = a.pointer('pointerUp', w / 2, h / 2);
      const pressedUp = a.get('pressed');
      const out = a.pointer('pointerMove', -50, -50);
      return { name, idle, vmHover, vmPressed, over, hoverOver, down, pressedDown, up, pressedUp, out, hoverOut: a.get('hover') };
    });
  }, INTERACTIVE);
  expect(errors).toEqual([]);
  for (const f of r) {
    expect(f.vmHover.hash, f.name).not.toBe(f.idle.hash);
    expect(f.vmPressed.hash, f.name).not.toBe(f.vmHover.hash);
    expect([f.hoverOver, f.pressedDown, f.pressedUp, f.hoverOut], f.name).toEqual([true, true, false, false]);
    expect(f.over.hash, f.name).toBe(f.vmHover.hash);
    expect(f.down.hash, f.name).toBe(f.vmPressed.hash);
    expect(f.up.hash, f.name).toBe(f.vmHover.hash);
    expect(f.out.hash, f.name).toBe(f.idle.hash);
  }
});

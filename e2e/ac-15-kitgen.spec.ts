import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseKitMd, SLIDER_TOKENS, sliderToken, TOKEN_FIELDS } from '../kits/kit-lint.ts';
import { ATELIER } from '../kits/kitgen/themes.ts';
import type { Metrics } from '../kits/kitgen/metrics.ts';
import { createMeasure, createRunWidth } from '../src/modules/web/kit/measure.ts';

// kitgen: kits/atelier.riv, written by
// kits/kitgen, holds all 21 primitives with the view models of KIT.md. In @rive-app/webgl2-advanced each artboard
// draws at the rect the host sets, changes its frame when a VM prop changes, fades in on `enter` and out on `exit`;
// the interactive ones also draw hover, pressed, focused and disabled, and their pointer listeners set hover and
// pressed through the state machine. Number counts up to a new value, Arc draws start..end of a ring of its
// thickness, Ghost pulses for ever in the shape of its kind, Image draws the VM image over a placeholder.
const kit = parseKitMd(readFileSync(new URL('../kits/KIT.md', import.meta.url), 'utf8'));
const metrics = JSON.parse(readFileSync(new URL('../kits/atelier.metrics.json', import.meta.url), 'utf8')) as Metrics;
// Input.caretX as the host sets it: px of the first `n` characters in the Input run style.
const runWidth = createRunWidth(metrics);
const caretX = (text: string, n: number) => runWidth('Input', text.slice(0, n));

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
  ['Number', 160, 48, 'value', 42],
  ['Arc', 88, 88, 'tone', 'accent'],
  ['Ghost', 240, 24, 'kind', 'line'],
  ['Image', 240, 160, 'src', 'PICTURE'],
];
/** A 2:1 picture, red left half, blue right half (the kit page draws and decodes it). */
const PICTURE = { w: 64, h: 32, left: '#ff0000', right: '#0000ff' };
/** Ghost pulses for ever: its frames are compared by painted area and box, not by hash. */
const PULSING = ['Ghost'];
const STATES = ['hover', 'pressed', 'focused', 'disabled'];
// [artboard, rect w, h, changes]: every KIT.md prop but Input.caretX (own tests) and Input.selX (moves a bar of selW, test below) and Input.caret (the index: the host turns it into caretX) and every enum value, then the states.
const INTERACTIVE: [string, number, number, [string, string | number | boolean][]][] = [
  ['Button', 120, 40, [['label', 'Send'], ['variant', 'secondary'], ['variant', 'tertiary'], ['variant', 'danger']]],
  ['Input', 240, 64, [['text', 'Hello'], ['placeholder', 'Search'], ['invalid', true], ['multiline', true], ['selW', 60]]],
  ['Toggle', 160, 28, [['label', 'Notify'], ['checked', true], ['kind', 'radio'], ['kind', 'switch']]],
  ['Slider', 240, 48, [['label', 'Volume'], ['value', 0.9]]],
  ['Select', 200, 40, [['label', 'Country'], ['open', true], ['invalid', true]]],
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

test('kitgen: the Atelier file holds the KIT.md view models, enums and Tokens', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async (names) => {
    const k = await window.kit;
    return { names: k.names, enums: k.enums, globals: k.globals, tokens: k.tokens,
      artboards: names.map((n) => k.open(n, 100, 100).structure) };
  }, CASES.map(([name]) => name));
  expect(errors).toEqual([]);
  expect(r.names).toEqual([...CASES.map(([name]) => name), 'Icon']); // Icon: host-drawn, after the 21 primitives
  expect(r.globals.sort()).toEqual(['Stream', 'Tokens']);
  expect(r.tokens).toEqual([...TOKEN_FIELDS, 'chart1', 'chart2', 'chart3', 'chart4', 'chart5', 'chart6', 'bg', 'backdropInk', 'backdrop', 'chartArea', 'chartGrid', 'chartLine',
    ...Object.keys(SLIDER_TOKENS).map(sliderToken)]); // kit chart palette, page/chart line tokens, and KIT.md Slider.bent tokens
  const enumValues = Object.fromEntries(r.enums.map((e) => [e.name, e.values]));
  r.artboards.forEach((structure, i) => {
    const name = CASES[i]![0];
    const spec = kit[name]!;
    expect(structure.viewModel).toBe(`${name}VM`);
    expect(structure.stateMachine).toBe('SM');
    const props = Object.fromEntries(structure.props.map((p) => [p.name, p.type === 'enumType' ? 'enum' : p.type]));
    const states = spec.interactive ? Object.fromEntries(STATES.map((b) => [b, 'boolean'])) : {};
    const reveal = ['Text', 'Surface'].includes(name) ? { reveal: 'number' } : {};
    const pulse = name === 'Surface' ? { pulse: 'trigger' } : {}; // KIT.md: the card's answer to a host impulse
    const bent = name === 'Slider' ? { bent: 'boolean' } : {}; // KIT.md: the host draws the Slider bent while it is dragged
    expect(props, name).toEqual({ ...spec.props, ...states, ...reveal, ...pulse, ...bent, enter: 'trigger', exit: 'trigger', patched: 'trigger' });
    for (const p of structure.props.filter((x) => x.type === 'enumType')) {
      expect(enumValues[p.enumName!], `${name}.${p.name}`).toEqual(spec.enums[p.name]);
    }
  });
});

test('kitgen: each Atelier artboard draws, reacts to a VM prop, enters and exits', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async ([cases, picture]) => {
    const k = await window.kit;
    const out = [];
    for (const [name, w, h, prop, value] of cases) {
      const a = k.open(name, w, h);
      const first = a.settle();
      const changed = value === 'PICTURE' ? await a.image(prop, picture) : a.set(prop, value);
      const entering = a.fire('enter', 6);
      const entered = a.settle();
      a.fire('exit', 1);
      out.push({ first, changed, entering, entered, exited: a.settle() });
    }
    return out;
  }, [CASES, PICTURE] as const);
  expect(errors).toEqual([]);
  expect(CASES.map(([name]) => name).sort()).toEqual(Object.keys(kit).sort());
  r.forEach((f, i) => {
    const [name, w, h] = CASES[i]!;
    const look = (x: typeof f.first) => (PULSING.includes(name) ? [x.painted, x.box] : x.hash);
    expect(f.first.painted, name).toBeGreaterThan(0);
    // Never more than the rect plus a 1 px antialiased edge (the Fit.layout rect is the host's).
    expect(f.first.painted, name).toBeLessThanOrEqual((w + 2) * (h + 2));
    expect(look(f.changed), name).not.toEqual(look(f.first));
    expect(f.entering.hash, name).not.toBe(f.changed.hash);
    expect(look(f.entered), name).toEqual(look(f.changed));
    expect(f.exited.painted, name).toBe(0);
  });
});

test('kitgen: Text hugs its height, Surface clear and Tokens.radius, Bar axis', async ({ page }) => {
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
  // Height = firstLine + (lines - 1) * lineHeight (metrics.ts): one line, several at 120 px, one at 400 px, h1 two.
  const { body, h1 } = metrics.styles;
  expect(r.one).toBeCloseTo(body!.firstLine, 1);
  const wrapped = (r.narrow - body!.firstLine) / body!.lineHeight; // lines - 1: the sentence is ~285 px in Atelier's body
  expect(wrapped).toBeGreaterThan(1.99);
  expect(wrapped).toBeCloseTo(Math.round(wrapped), 1);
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

// One test per artboard: all seven in one ran close to the timeout on a loaded machine.
for (const [name, w, h, changes] of INTERACTIVE) {
  test(`kitgen: every VM prop and state of ${name} changes its frame`, async ({ page }) => {
    const covered = new Set([...changes.map(([prop]) => prop), ...(name === 'Input' ? ['caret', 'caretX', 'selX'] : [])]);
    expect([...covered].sort(), name).toEqual(Object.keys(kit[name]!.props).sort());
    const errors = await load(page);
    const r = await page.evaluate(async ([name, w, h, changes, states]) => {
      const k = await window.kit;
      const a = k.open(name, w, h);
      const idle = a.settle();
      // Each change from the default, then the default again.
      return [...changes, ...states.map((s): [string, boolean] => [s, true])].map(([prop, value]) => {
        const before = a.get(prop);
        const changed = a.set(prop, value).hash;
        const back = a.set(prop, before).hash;
        return { prop: `${name}.${prop}=${value}`, idle: idle.hash, changed, back };
      });
    }, [name, w, h, changes, STATES] as const);
    expect(errors).toEqual([]);
    for (const c of r) {
      expect(c.changed, c.prop).not.toBe(c.idle);
      expect(c.back, c.prop).toBe(c.idle);
    }
  });

  test(`kitgen: disabled ${name} draws no hover or press, set by the VM or by the pointer`, async ({ page }) => {
    const errors = await load(page);
    const r = await page.evaluate(async ([name, w, h]) => {
      const k = await window.kit;
      const a = k.open(name, w, h);
      const disabled = a.set('disabled', true);
      // Fallback path: the host writes the VM booleans; main path: pointer events into the SM (the host sends none to
      // a disabled control, the kit ignores them too).
      const vm = [a.set('hover', true), a.set('pressed', true)];
      a.set('pressed', false, 0);
      a.set('hover', false, 0);
      const pointer = [a.pointer('pointerMove', w / 2, h / 2), a.pointer('pointerDown', w / 2, h / 2)];
      // A hovered, pressed control that turns disabled drops both looks.
      const b = k.open(name, w, h);
      b.set('hover', true, 0);
      b.set('pressed', true);
      const turned = b.set('disabled', true);
      // Enabled again, the hover and press still set come back.
      const back = b.set('disabled', false);
      const c = k.open(name, w, h);
      c.set('hover', true, 0);
      return { disabled: disabled.hash, hashes: [...vm, ...pointer, turned].map((f) => f.hash), back: back.hash,
        looked: c.set('pressed', true).hash };
    }, [name, w, h] as const);
    expect(errors).toEqual([]);
    expect(r.hashes, name).toEqual(r.hashes.map(() => r.disabled));
    expect(r.back, name).toBe(r.looked);
    expect(r.back, name).not.toBe(r.disabled);
  });
}

test('kitgen: the focus ring shows its full width inside the artboard edge, then a gap before the body', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async () => {
    const k = await window.kit;
    // Button 120 × 40 at (140, 80): two pixels of ring from each edge, then the gap before the body (focus.gap 3).
    const b = k.open('Button', 120, 40);
    b.set('focused', true);
    const ring = [[140, 100], [141, 100], [259, 100], [258, 100], [200, 80], [200, 81], [200, 119], [200, 118]]
      .map(([x, y]) => b.pixel(x!, y!));
    const gap = [b.pixel(142, 100), b.pixel(200, 82)];
    return { ring, gap };
  });
  expect(errors).toEqual([]);
  const color = ATELIER.focus.color;
  const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255, 255];
  expect(r.ring).toEqual(r.ring.map(() => rgb));
  expect(r.gap.map((px) => px[3])).toEqual([0, 0]);
});

test('kitgen: Kit.measure is the width the runtime needs for one line: a Text that wide stays on it, one 0.004 px narrower wraps', async ({ page }) => {
  const errors = await load(page);
  const measure = createMeasure(metrics);
  // The first three sum to 20.004, 35.004 and 32.004 px by the font's own advances, which the runtime wraps. The last
  // two have kerned pairs; measure applies the kerning too, so it is exact for them as well (checked against the runtime).
  const cases = ([['caption', 'Apr'], ['caption', 'Actual'], ['label', 'Born'], ['body', 'Revenue by region'], ['h1', 'Q4 Revenue Breakdown']] as const)
    .map(([style, text]) => ({ style, text, w: measure(style, text, 1e6).w }));
  const r = await page.evaluate(async (cases) => {
    const k = await window.kit;
    // Height of what is painted in a Text artboard `width` px wide: one line or two.
    const height = (style: string, text: string, width: number) => {
      const a = k.open('Text', width, 120);
      a.set('style', style, 0);
      return a.set('text', text).box.h;
    };
    return cases.map(({ style, text, w }) => [height(style, text, w + 0.001), height(style, text, w - 0.004)]);
  }, cases);
  expect(errors).toEqual([]);
  cases.forEach(({ style, text }, i) => {
    const line = metrics.styles[style]!.lineHeight;
    expect(r[i]![0], `${text}: fits`).toBeLessThan(line);
    expect(r[i]![1], `${text}: wraps`).toBeGreaterThan(line);
  });
});

test('kitgen: a long single line Input scrolls to the caret while focused and its line clips the text at the padding', async ({ page }) => {
  const errors = await load(page);
  const long = 'The quick brown fox jumps over the lazy dog and keeps on running far away';
  const r = await page.evaluate(async ([text, xs]) => {
    const k = await window.kit;
    // Pixels that differ between two frames.
    const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if ([0, 1, 2, 3].some((c) => a[i + c] !== b[i + c])) n++;
      return n;
    };
    // Pixels that change when the caret goes from index `from` to `to` (xs: the caretX of each index).
    const caretMoves = (a: ReturnType<typeof k.open>, from: number, to: number) => {
      a.set('caretX', xs[from]!);
      const px = a.pixels();
      a.set('caretX', xs[to]!);
      return diff(px, a.pixels());
    };
    const i = k.open('Input', 240, 40);
    i.set('text', text);
    const blurred = [i.set('caretX', 0).hash, i.set('caretX', xs[text.length]!).hash];
    i.set('focused', true);
    const single = [caretMoves(i, 1, 0), caretMoves(i, text.length, text.length - 1)];
    // The field is at (80, 80): ring 3 px, border, then 8 px of padding on both sides. The text starts after the left
    // padding at caret 0 and ends at the right one after caret `text.length`, so it runs past both ends of the line.
    i.set('caretX', 0);
    const start = i.pixels();
    i.set('caretX', xs[text.length]!);
    const end = i.pixels();
    const columns = (px: Uint8ClampedArray, xs: number[]) => xs.map((x) => Array.from({ length: 32 }, (_, n) =>
      Array.from(px.subarray(((84 + n) * 400 + x) * 4, ((84 + n) * 400 + x) * 4 + 4)).join()).join(';')).join('|');
    // Ring (x 80-82) and padding (85-89 left, 311-315 right; the clip edge antialiases at 90-91 and 309) at the end of the text against its start.
    const edges = [[80, 81, 82], [85, 86, 87, 88, 89], [311, 312, 313, 314, 315], [317, 318, 319]]
      .map((xs) => columns(start, xs) === columns(end, xs));
    const m = k.open('Input', 240, 64);
    m.set('text', text, 0);
    m.set('multiline', true, 0);
    m.set('focused', true, 0);
    const multi = [caretMoves(m, 1, 0), caretMoves(m, text.length, 0)];
    return { blurred, single, multi, edges };
  }, [long, Array.from({ length: long.length + 1 }, (_, n) => caretX(long, n))] as [string, number[]]);
  expect(errors).toEqual([]);
  // Blurred, the text shows from its start wherever the caret is. Focused, a caret past the field's width scrolls
  // the text (the whole line changes), not only the caret. Multiline, the text wraps at the field's width wherever the
  // caret is: from its end to its start only the caret changes.
  expect(r.blurred[1]).toBe(r.blurred[0]);
  expect(r.single[1]).toBeGreaterThan(5 * r.single[0]!);
  expect(r.multi[0]).toBeGreaterThan(0);
  expect(r.multi[1]).toBeLessThanOrEqual(r.multi[0]!);
  // The line clips scrolled text: ring, border and padding look the same with the caret at the start and the end.
  expect(r.edges).toEqual([true, true, true, true]);
});

test('kitgen: Input selX moves the selection bar, selW 0 draws none', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async () => {
    const k = await window.kit;
    const i = k.open('Input', 240, 40);
    i.set('text', 'Hello, world', 0);
    const none = i.settle().hash;
    const noneX = i.set('selX', 40).hash;
    const bar = i.set('selW', 60).hash;
    const moved = i.set('selX', 0).hash;
    const gone = i.set('selW', 0).hash;
    return { none, noneX, bar, moved, gone };
  });
  expect(errors).toEqual([]);
  expect(r.noneX).toBe(r.none);
  expect(r.bar).not.toBe(r.none);
  expect(r.moved).not.toBe(r.bar);
  expect(r.gone).toBe(r.none);
});

test('kitgen: the Input caret stands caretX px from the start of the text: right after the last glyph, narrow or wide', async ({ page }) => {
  const errors = await load(page);
  const words = ['iiii', 'WWWW', 'Hello, world'];
  const r = await page.evaluate(async (cases) => {
    const k = await window.kit;
    return cases.map(([text, x]) => {
      const i = k.open('Input', 240, 40);
      i.set('text', text, 0);
      i.set('caretX', x);
      const blurred = i.pixels();
      i.set('focused', true);
      const focused = i.pixels();
      // Dark columns of the text band. The field is at (80, 80) on a canvas 400 px wide; ring, border and padding
      // end before x 92.
      const dark = (px: Uint8ClampedArray, x: number) =>
        Array.from({ length: 24 }, (_, n) => ((88 + n) * 400 + x) * 4).some((o) => px[o + 3]! > 128 && px[o]! + px[o + 1]! + px[o + 2]! < 300);
      const cols = Array.from({ length: 208 }, (_, n) => 92 + n);
      const caret = cols.filter((c) => dark(focused, c) && !dark(blurred, c));
      return { textEnd: Math.max(...cols.filter((c) => dark(blurred, c))), from: caret[0]!, to: caret.at(-1)! };
    });
  }, words.map((w) => [w, caretX(w, w.length)] as [string, number]));
  expect(errors).toEqual([]);
  // The caret (1.5 px) starts within 3 px after the last dark column of the text: the glyph's side bearing and its
  // antialiased edge. A caret placed by a mean advance was 15 px off for "iiii" and inside the text for "WWWW".
  r.forEach(({ textEnd, from, to }, n) => {
    expect(from - textEnd, words[n]).toBeGreaterThanOrEqual(1);
    expect(from - textEnd, words[n]).toBeLessThanOrEqual(3);
    expect(to - from, words[n]).toBeLessThanOrEqual(2);
  });
  // And it moves by the difference of the two widths.
  expect(Math.abs(r[1]!.from - r[0]!.from - (caretX('WWWW', 4) - caretX('iiii', 4)))).toBeLessThanOrEqual(1);
});

test('kitgen: Input caret moves only while focused, Slider value is clamped, Toggle switch slides', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async ([x3, x5]) => {
    const k = await window.kit;
    const i = k.open('Input', 240, 40);
    i.set('text', 'Hello');
    const blurred = i.settle();
    const hint = i.set('placeholder', 'Search'); // text is not empty: the placeholder stays hidden
    const blurredMoved = i.set('caretX', x3);
    const focused = i.set('focused', true);
    const moved = i.set('caretX', x5);
    const index = i.set('caret', 1); // the index alone moves nothing: the kit draws the caret at caretX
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
    return { blurred, hint, blurredMoved, focused, moved, index, emptyA, emptyB, full, over, empty, under, off, on };
  }, [caretX('Hello', 3), caretX('Hello', 5)] as [number, number]);
  expect(errors).toEqual([]);
  expect(r.hint.hash).toBe(r.blurred.hash);
  expect(r.emptyB.hash).not.toBe(r.emptyA.hash);
  expect(r.blurredMoved.hash).toBe(r.blurred.hash);
  expect(r.focused.hash).not.toBe(r.blurred.hash);
  expect(r.moved.hash).not.toBe(r.focused.hash);
  expect(r.index.hash).toBe(r.moved.hash);
  expect(r.over.hash).toBe(r.full.hash);
  expect(r.under.hash).toBe(r.empty.hash);
  expect(r.full.hash).not.toBe(r.empty.hash);
  // The knob and the accent track: painted area stays, the frame changes.
  expect(r.on.box).toEqual(r.off.box);
  expect(r.on.hash).not.toBe(r.off.hash);
});

test('kitgen: a pointer over each interactive artboard sets hover and pressed through its listeners', async ({ page }) => {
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
      // Main path: pointer events into the SM, in artboard coordinates.
      const over = a.pointer('pointerMove', w / 2, h / 2);
      const hoverOver = a.get('hover');
      const down = a.pointer('pointerDown', w / 2, h / 2);
      const pressedDown = a.get('pressed');
      const up = a.pointer('pointerUp', w / 2, h / 2);
      const pressedUp = a.get('pressed');
      const out = a.pointer('pointerMove', -50, -50);
      const hoverOut = a.get('hover');
      // The outer pixel and a half, where the focus ring is drawn, is part of the artboard too.
      a.pointer('pointerMove', 0.75, h / 2);
      return { name, idle, vmHover, vmPressed, over, hoverOver, down, pressedDown, up, pressedUp, out, hoverOut,
        hoverEdge: a.get('hover') };
    });
  }, INTERACTIVE);
  expect(errors).toEqual([]);
  for (const f of r) {
    expect(f.vmHover.hash, f.name).not.toBe(f.idle.hash);
    expect(f.vmPressed.hash, f.name).not.toBe(f.vmHover.hash);
    expect([f.hoverOver, f.pressedDown, f.pressedUp, f.hoverOut, f.hoverEdge], f.name).toEqual([true, true, false, false, true]);
    expect(f.over.hash, f.name).toBe(f.vmHover.hash);
    expect(f.down.hash, f.name).toBe(f.vmPressed.hash);
    expect(f.up.hash, f.name).toBe(f.vmHover.hash);
    expect(f.out.hash, f.name).toBe(f.idle.hash);
  }
});

// [artboard, rect w, h, changes]: every KIT.md prop and enum value of the special primitives except Image.src (tested separately).
const SPECIAL: [string, number, number, [string, string | number][]][] = [
  ['Number', 160, 48, [['value', 42], ['prefix', '$'], ['suffix', '%'], ['decimals', 2]]],
  ['Arc', 88, 88, [['start', 0.25], ['end', 0.5], ['thickness', 1], ['tone', 'accent'], ['tone', 'positive'],
    ['tone', 'negative'], ['tone', 'warning']]],
  ['Ghost', 240, 48, [['kind', 'line'], ['kind', 'chart']]],
];

test('kitgen: every VM prop of Number, Arc and Ghost changes its frame, the default comes back', async ({ page }) => {
  for (const [name, , , changes] of SPECIAL) {
    expect(new Set(changes.map(([prop]) => prop)), name).toEqual(new Set(Object.keys(kit[name]!.props)));
  }
  expect(SPECIAL[2]![3].map(([, v]) => v)).toEqual(kit.Ghost!.enums.kind!.slice(1));
  const errors = await load(page);
  const r = await page.evaluate(async (cases) => {
    const k = await window.kit;
    return cases.map(([name, w, h, changes]) => {
      const a = k.open(name, w, h);
      const idle = a.settle();
      return changes.map(([prop, value]) => {
        const before = a.get(prop);
        const changed = a.set(prop, value);
        const back = a.set(prop, before);
        return { name, prop: `${name}.${prop}=${value}`, idle, changed, back };
      });
    }).flat();
  }, SPECIAL);
  expect(errors).toEqual([]);
  for (const c of r) {
    const look = (x: typeof c.idle) => (PULSING.includes(c.name) ? [x.painted, x.box] : x.hash);
    expect(look(c.changed), c.prop).not.toEqual(look(c.idle));
    expect(look(c.back), c.prop).toEqual(look(c.idle));
  }
});

test('kitgen: Number counts up to a new value, then holds it; decimals widen it', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async () => {
    const k = await window.kit;
    const n = k.open('Number', 160, 48);
    const zero = n.settle();
    const early = n.set('value', 1000, 6);
    const later = n.step(6);
    const done = n.settle();
    const held = n.settle();
    const decimals = n.set('decimals', 2);
    return { zero, early, later, done, held, decimals };
  });
  expect(errors).toEqual([]);
  // Mid count the frame keeps changing, and shows fewer digits than 1000; then it stops on 1000.
  expect(new Set([r.zero.hash, r.early.hash, r.later.hash, r.done.hash]).size).toBe(4);
  expect(r.early.box.w).toBeLessThan(r.done.box.w);
  expect(r.held.hash).toBe(r.done.hash);
  // "1000.00": same left edge, wider.
  expect(r.decimals.box.x).toBe(r.done.box.x);
  expect(r.decimals.box.w).toBeGreaterThan(r.done.box.w);
});

test('kitgen: Arc paints start..end clockwise from 12 o\'clock, thickness of the radius, in the largest centered circle', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async () => {
    const k = await window.kit;
    const a = k.open('Arc', 200, 200); // canvas 400 × 200: the circle is centered at (200, 100), R = 100
    a.set('thickness', 0.35);
    const quarter = a.set('end', 0.25);
    const half = a.set('end', 0.5);
    const full = a.set('end', 1);
    a.set('end', 0.5);
    const second = a.set('start', 0.25);
    a.set('start', 0);
    a.set('end', 0.25);
    const thin = a.set('thickness', 0.1);
    const pie = a.set('thickness', 1);
    // One rect, three sectors of a pie (scene fixture chart.json): they tile the disc.
    const sectors = [[0, 0.55], [0.55, 0.85], [0.85, 1]].map(([start, end]) => {
      const s = k.open('Arc', 200, 200);
      s.set('thickness', 1);
      s.set('start', start!);
      return s.set('end', end!).painted;
    });
    const wide = k.open('Arc', 300, 120).settle();
    const tall = k.open('Arc', 80, 180).settle();
    return { quarter, half, full, second, thin, pie, sectors, wide, tall };
  });
  expect(errors).toEqual([]);
  // Painted area follows start..end and thickness: the area of that part of the ring, plus at most its 1 px
  // antialiased outline (two arcs and two radial edges). R = 100, the hole 100 (1 - thickness).
  const parts: [keyof typeof r, number, number][] = [['quarter', 0.35, 0.25], ['half', 0.35, 0.5], ['full', 0.35, 1],
    ['second', 0.35, 0.25], ['thin', 0.1, 0.25], ['pie', 1, 0.25]];
  for (const [part, t, turn] of parts) {
    const hole = 100 * (1 - t);
    const area = Math.PI * (100 ** 2 - hole ** 2) * turn;
    const outline = 2 * Math.PI * (100 + hole) * turn + 2 * (100 - hole);
    const { painted } = r[part] as { painted: number };
    expect(painted, part).toBeGreaterThanOrEqual(area);
    expect(painted, part).toBeLessThanOrEqual(area + outline);
  }
  // 0..0.25 is the top right quadrant, 0..0.5 the right half, 0.25..0.5 the bottom right quadrant (±1 px of edge).
  expect(r.quarter.box).toEqual({ x: 199, y: 0, w: 101, h: 101 });
  expect(r.half.box).toEqual({ x: 199, y: 0, w: 101, h: 200 });
  expect(r.full.box).toEqual({ x: 100, y: 0, w: 200, h: 200 });
  expect(r.second.box).toEqual({ x: 199, y: 99, w: 101, h: 101 });
  expect(r.sectors.reduce((a, b) => a + b) / (Math.PI * 100 ** 2)).toBeCloseTo(1, 1);
  // A rect that is not square: the circle is its shorter side, centered.
  expect(r.wide.box).toEqual({ x: 140, y: 40, w: 120, h: 120 });
  expect(r.tall.box).toEqual({ x: 160, y: 60, w: 80, h: 80 });
});

test('kitgen: Ghost pulses in the shape of its kind', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async () => {
    const k = await window.kit;
    const g = k.open('Ghost', 240, 48);
    const pulse = [g.settle(), g.step(15), g.step(15), g.step(15)];
    const line = g.set('kind', 'line');
    const chart = g.set('kind', 'chart');
    const block = g.set('kind', 'block');
    return { pulse, line, chart, block };
  });
  expect(errors).toEqual([]);
  // The pulse changes the colors only, frame after frame.
  expect(new Set(r.pulse.map((f) => f.hash)).size).toBe(r.pulse.length);
  for (const f of r.pulse) expect([f.painted, f.box]).toEqual([r.pulse[0]!.painted, r.pulse[0]!.box]);
  // block fills the rect (240 × 48 at (80, 76)); line is a full width bar, centered; chart bars stand on the bottom.
  expect(r.block.box).toEqual({ x: 80, y: 76, w: 240, h: 48 });
  expect(r.line.box.w).toBe(240);
  expect(r.line.box.h).toBeLessThan(48);
  expect(r.line.box.y + r.line.box.h / 2).toBeCloseTo(100, 0);
  expect(r.chart.box.y + r.chart.box.h).toBe(124);
  expect(r.chart.box.h).toBeLessThan(48);
  expect(new Set([r.block.painted, r.line.painted, r.chart.painted]).size).toBe(3);
});

test('kitgen: Image covers its rect with the VM image, clipped to the corners; cleared shows the placeholder', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async (picture) => {
    const k = await window.kit;
    const i = k.open('Image', 240, 160); // at (80, 20) on the 400 × 200 canvas
    const empty = i.settle();
    const placeholder = i.pixel(200, 100);
    const shown = await i.image('src', picture);
    // Left and right of the middle, and near the top edge, where `contain` would leave the placeholder.
    const px = [i.pixel(140, 100), i.pixel(260, 100), i.pixel(140, 22), i.pixel(80, 20)];
    const cleared = await i.image('src', null);
    return { empty, placeholder, shown, px, cleared };
  }, PICTURE);
  expect(errors).toEqual([]);
  expect(r.shown.hash).not.toBe(r.empty.hash);
  expect(r.shown.box).toEqual(r.empty.box);
  expect(r.shown.painted).toBe(r.empty.painted); // rounded corners clip the image as they do the placeholder
  const [left, right, top, corner] = r.px;
  expect(left).toEqual([255, 0, 0, 255]);
  expect(right).toEqual([0, 0, 255, 255]);
  expect(top).toEqual([255, 0, 0, 255]);
  expect(corner![3]).toBe(0);
  expect(r.placeholder.slice(0, 3)).not.toEqual([255, 0, 0]);
  expect(r.cleared.hash).toBe(r.empty.hash);
});

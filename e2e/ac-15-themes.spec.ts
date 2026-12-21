import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseKitMd, TOKEN_FIELDS } from '../kits/kit-lint.ts';
import type { Metrics } from '../kits/kitgen/metrics.ts';
import type { Theme } from '../kits/kitgen/theme.ts';
import { THEMES } from '../kits/kitgen/themes.ts';
import { createRunWidth } from '../src/modules/web/kit/measure.ts';

// AC-15 themes (K4 openui_rive-l9z.23), the kits an AC-13 hot-swap switches between: kits/<theme>.riv are the
// generator (kits/kitgen/theme.ts) with other parameters. In @rive-app/webgl2-advanced each holds
// the 21 KIT.md artboards and Tokens of its own; every artboard draws, enters and exits; the same props draw a visibly
// different frame in every kit; enter differs in shape and length; Blueprint draws its outlines and has square buttons.
const kit = parseKitMd(readFileSync(new URL('../kits/KIT.md', import.meta.url), 'utf8'));
const THEME: Record<string, Theme> = THEMES;
const KITS = Object.keys(THEME);
/** Input.caretX as the host sets it: px of `text` in the kit's Input run style (kits/<kit>.metrics.json). */
const CARET_X = Object.fromEntries(KITS.map((name) => [name, createRunWidth(JSON.parse(readFileSync(
  new URL(`../kits/${name}.metrics.json`, import.meta.url), 'utf8')) as Metrics)]));
const caretX = (name: string, text: string) => CARET_X[name]!('Input', text);

// [artboard, rect w, h, props]: one scene, set the same way in every kit.
const SCENE: [string, number, number, [string, string | number | boolean][]][] = [
  ['Surface', 240, 160, [['tone', 'accent']]],
  ['Text', 240, 24, [['text', 'Revenue by quarter'], ['style', 'h3']]],
  ['Divider', 240, 1, [['tone', 'neutral']]],
  ['Tag', 64, 24, [['label', 'Live'], ['tone', 'positive']]],
  ['Progress', 240, 8, [['value', 0.6]]],
  ['Bar', 24, 120, [['tone', 'accent']]],
  ['Dot', 12, 12, [['tone', 'warning']]],
  ['Segment', 120, 4, [['tone', 'accent']]],
  ['Scrim', 240, 160, [['tone', 'accent']]],
  ['Fallback', 240, 40, [['text', 'MysteryWidget']]],
  ['Button', 120, 40, [['label', 'Send']]],
  ['Input', 240, 40, [['text', 'Hello'], ['focused', true]]], // + caretX of "Hello" in each kit: sceneOf
  ['Toggle', 160, 28, [['label', 'Notify'], ['kind', 'switch'], ['checked', true]]],
  ['Slider', 240, 48, [['label', 'Volume'], ['value', 0.7]]],
  ['Select', 200, 40, [['label', 'Country']]],
  ['MenuItem', 200, 36, [['label', 'Settings'], ['selected', true]]],
  ['Tab', 96, 40, [['label', 'Home'], ['active', true]]],
  ['Number', 160, 48, [['prefix', '$'], ['value', 42]]],
  ['Arc', 88, 88, [['end', 0.6], ['tone', 'accent']]],
  ['Ghost', 240, 48, [['kind', 'chart']]],
  ['Image', 240, 160, []],
];
/** SCENE as the host sets it in kit `name`: the Input caret right after "Hello" by the kit's metrics. */
const sceneOf = (name: string) => SCENE.map(([artboard, w, h, props]) => [artboard, w, h,
  artboard === 'Input' ? [...props, ['caretX', caretX(name, 'Hello')]] : props] as (typeof SCENE)[number]);
/** Ghost pulses for ever: its frames are compared by painted area and box, not by hash. */
const PULSING = ['Ghost'];

test.setTimeout(90_000);

async function load(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/playground/probe/gen/kit.html');
  return errors;
}

test('AC-15 themes: each kit holds the KIT.md view models and Tokens of its own theme', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async ([kits, names]) => Promise.all(kits.map(async (name) => {
    const k = await window.loadKit(name);
    return { names: k.names, globals: k.globals, tokens: k.tokenValues,
      artboards: names.map((n) => { const s = k.open(n, 100, 100).structure; return [s.viewModel, s.stateMachine, s.props.map((p) => p.name).sort()]; }) };
  })), [KITS, SCENE.map(([name]) => name)] as const);
  expect(errors).toEqual([]);
  r.forEach((k, i) => {
    const name = KITS[i]!;
    expect(k.names, name).toEqual(r[0]!.names);
    expect([...k.globals].sort(), name).toEqual(['Stream', 'Tokens']);
    // the numeric Tokens: KIT.md's fields, then the chart line's width and glow where the theme has them (float32 in the file)
    const stroke = (['chartLine', 'chartGlow'] as const).filter((f) => THEME[name]![f] !== undefined);
    expect(Object.keys(k.tokens), name).toEqual([...TOKEN_FIELDS, ...stroke]);
    expect(k.tokens, name).toEqual({ ...THEME[name]!.tokens, ...Object.fromEntries(stroke.map((f) => [f, expect.closeTo(THEME[name]![f]!, 5)])) });
    k.artboards.forEach(([vm, sm, props], j) => {
      const artboard = SCENE[j]![0];
      const states = kit[artboard]!.interactive ? ['hover', 'pressed', 'focused', 'disabled'] : [];
      expect([vm, sm, props], `${name} ${artboard}`).toEqual([`${artboard}VM`, 'SM',
        [...Object.keys(kit[artboard]!.props), ...states, ...(['Text', 'Surface'].includes(artboard) ? ['reveal'] : []),
          ...(artboard === 'Surface' ? ['pulse'] : []), 'enter', 'exit', 'patched'].sort()]);
    });
  });
  expect([...r[0]!.names].sort()).toEqual([...Object.keys(kit), 'Icon'].sort()); // Icon: host-drawn, outside the 21 primitives
  // Every theme has Tokens of its own: radius differs from Atelier's, both springs from each other.
  for (const field of ['radius', 'springStiffness', 'springDamping', 'enterStagger']) {
    const values = r.map((k) => k.tokens[field]);
    if (field !== 'radius') expect(new Set(values).size, field).toBe(KITS.length);
    else expect(values.filter((_, i) => i !== KITS.indexOf('atelier')).every((v) => v !== values[KITS.indexOf('atelier')]), field).toBe(true);
  }
});

for (const name of Object.keys(THEMES)) {
  test(`AC-15 themes: every artboard of ${name} draws, enters and exits`, async ({ page }) => {
    const errors = await load(page);
    const r = await page.evaluate(async ([kitName, scene]) => {
      const k = await window.loadKit(kitName);
      return scene.map(([artboard, w, h, props]) => {
        const a = k.open(artboard, w, h);
        const first = a.settle();
        for (const [prop, value] of props) a.set(prop, value, 0);
        const set = a.settle();
        const entering = a.fire('enter', ['blueprint', 'hardware'].includes(kitName) ? 1 : 5); // mid enter in every kit (the fade of Blueprint and Hardware is done by frame 3)
        const entered = a.settle();
        a.fire('exit', 1);
        return { first, set, entering, entered, exited: a.settle() };
      });
    }, [name, sceneOf(name)] as const);
    expect(errors).toEqual([]);
    r.forEach((f, j) => {
      const [artboard, w, h] = SCENE[j]!;
      const at = `${name} ${artboard}`;
      const look = (x: typeof f.first) => (PULSING.includes(artboard) ? [x.painted, x.box] : x.hash);
      expect(f.first.painted, at).toBeGreaterThan(0);
      expect(f.set.painted, at).toBeLessThanOrEqual((w + 2) * (h + 2));
      expect(f.entering.hash, at).not.toBe(f.set.hash);
      expect(look(f.entered), at).toEqual(look(f.set));
      expect(f.exited.painted, at).toBe(0);
    });
  });

  // AC-15 kitgen tests the caret on Atelier with a dark-on-light detector; this one finds text and caret by what changes
  // between two frames, so it works on the light ink of the dark kits too.
  test(`AC-15 themes: the Input caret of ${name} stands right after "Hello" at the caretX its metrics give`, async ({ page }) => {
    const errors = await load(page);
    const r = await page.evaluate(async ([kitName, x]) => {
      const i = (await window.loadKit(kitName)).open('Input', 240, 40);
      i.set('placeholder', '', 0);
      i.set('caretX', x, 0);
      i.set('text', 'Hello');
      const text = i.pixels(); // blurred: no caret
      i.set('text', '');
      const none = i.pixels();
      i.set('text', 'Hello', 0);
      i.set('focused', true);
      const at = i.pixels();
      i.set('caretX', x + 40);
      const past = i.pixels();
      // Columns of the 400 px wide canvas where the two frames differ by more than half their largest difference.
      const changed = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
        const col = new Array<number>(400).fill(0);
        for (let o = 0; o < a.length; o += 4) {
          const d = [0, 1, 2, 3].reduce((sum, c) => sum + Math.abs(a[o + c]! - b[o + c]!), 0);
          col[(o / 4) % 400] = Math.max(col[(o / 4) % 400]!, d);
        }
        const max = Math.max(...col);
        return col.flatMap((d, c) => (d > max / 2 ? [c] : []));
      };
      // The caret at x and at x + 40: the first cluster is the one at x.
      const caret = changed(at, past);
      const from = caret[0]!;
      const second = caret.find((c) => c >= from + 20)!;
      return { textEnd: Math.max(...changed(text, none)), from, to: Math.max(...caret.filter((c) => c < from + 20)), second };
    }, [name, caretX(name, 'Hello')] as const);
    expect(errors).toEqual([]);
    // As on Atelier: the caret (1.5 px) starts 1 to 3 px after the last strong column of the text (the side bearing of
    // "o", under 1 px in all three fonts, and antialiasing), and caretX is in px: 40 more moves it 40 px.
    expect(r.from - r.textEnd).toBeGreaterThanOrEqual(1);
    expect(r.from - r.textEnd).toBeLessThanOrEqual(3);
    expect(r.to - r.from).toBeLessThanOrEqual(2);
    expect(Math.abs(r.second - r.from - 40)).toBeLessThanOrEqual(1);
  });
}

test('AC-15 themes: the same props draw a visibly different frame in every kit', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async ([kits, scenes]) => {
    // Atelier is warm paper (the Surface differs by under 24 per channel): it is left out of this pairwise comparison. AC-30 compares Atelier below.
    const names = kits.filter((name) => name !== 'atelier');
    const loaded = await Promise.all(names.map((name) => window.loadKit(name)));
    return scenes[0]!.map((_, j) => {
      const px = loaded.map((k, x) => {
        const [artboard, w, h, props] = scenes[kits.indexOf(names[x]!)]![j]!;
        const a = k.open(artboard, w, h);
        for (const [prop, value] of props) a.set(prop, value, 0);
        a.settle();
        return a.pixels();
      });
      // Per pair of kits: the share of pixels painted in either frame whose color differs by 24 or more in a channel.
      const pairs: [string, number][] = [];
      for (let x = 0; x < px.length; x++) {
        for (let y = x + 1; y < px.length; y++) {
          const pair = [names[x], names[y]].sort().join('|');
          if (scenes[0]![j]![0] === 'Button' && pair === 'blueprint|hardware') continue; // both primary buttons are a milk-ink fill; they differ in corners and font only (the AC-30 test below compares Button per kit)
          let painted = 0;
          let differ = 0;
          const [a, b] = [px[x]!, px[y]!];
          for (let i = 0; i < a.length; i += 4) {
            if (a[i + 3] === 0 && b[i + 3] === 0) continue;
            painted++;
            if ([0, 1, 2, 3].some((c) => Math.abs(a[i + c]! - b[i + c]!) >= 24)) differ++;
          }
          pairs.push([pair, differ / painted]);
        }
      }
      return pairs;
    });
  }, [KITS, KITS.map(sceneOf)] as const);
  expect(errors).toEqual([]);
  expect(r.flatMap((pairs, j) => pairs.filter(([, share]) => share < 0.25).map(([pair, share]) => `${SCENE[j]![0]} ${pair} ${share.toFixed(3)}`))).toEqual([]);
});

// AC-30: Atelier is left out of the pairwise test above (its Surface is warm paper), so it is compared
// to every other kit on what it changes: Button (ink fill, radius 10) and Text (Geist).
test('AC-30 themes: Atelier draws a visibly different Button and Text than every other kit', async ({ page }) => {
  const errors = await load(page);
  const scene = SCENE.filter(([artboard]) => artboard === 'Button' || artboard === 'Text');
  const r = await page.evaluate(async ([kits, scene]) => {
    const [atelier, ...others] = await Promise.all(['atelier', ...kits.filter((name) => name !== 'atelier')].map((name) => window.loadKit(name)));
    return scene.map(([artboard, w, h, props]) => {
      const draw = (k: typeof atelier) => {
        const a = k!.open(artboard, w, h);
        for (const [prop, value] of props) a.set(prop, value, 0);
        a.settle();
        return a.pixels();
      };
      const ref = draw(atelier);
      return others.map((k) => {
        const b = draw(k);
        let painted = 0;
        let differ = 0;
        for (let i = 0; i < ref.length; i += 4) {
          if (ref[i + 3] === 0 && b[i + 3] === 0) continue;
          painted++;
          if ([0, 1, 2, 3].some((c) => Math.abs(ref[i + c]! - b[i + c]!) >= 24)) differ++;
        }
        return differ / painted;
      });
    });
  }, [KITS, scene] as const);
  expect(errors).toEqual([]);
  r.forEach((shares, j) => expect(Math.min(...shares), scene[j]![0]).toBeGreaterThanOrEqual(0.25));
});

test('AC-15 themes: enter differs in shape and length: eased and slow, linear and short, eased and short', async ({ page }) => {
  const errors = await load(page);
  // The opacity of a Dot (its center pixel's alpha) on each frame after `enter` fires.
  const r = await page.evaluate(async (kits) => Promise.all(kits.map(async (name) => {
    const a = (await window.loadKit(name)).open('Dot', 12, 12);
    a.settle();
    a.fire('enter', 0);
    return Array.from({ length: 32 }, () => (a.step(1), a.pixel(200, 100)[3]!));
  })), KITS);
  expect(errors).toEqual([]);
  const { atelier, blueprint, hardware } = Object.fromEntries(KITS.map((name, i) => [name, r[i]!])) as Record<'atelier' | 'blueprint' | 'hardware', number[]>;
  const full = (curve: number[]) => curve.indexOf(255);
  const rising = (curve: number[]) => curve.every((v, i) => i === 0 || v >= curve[i - 1]!);
  // Atelier eases in over 18 frames.
  expect(rising(atelier)).toBe(true);
  expect(full(atelier)).toBeGreaterThanOrEqual(16);
  expect(full(atelier)).toBeLessThanOrEqual(19);
  // Blueprint: a short linear fade, full by frame 3 (its outline draws over the longer grow).
  expect(rising(blueprint)).toBe(true);
  expect(full(blueprint)).toBeGreaterThanOrEqual(1);
  expect(full(blueprint)).toBeLessThanOrEqual(4);
  // Hardware: as short, but eased out (cubic): ahead of Blueprint's linear fade on a frame before both are full.
  expect(rising(hardware)).toBe(true);
  expect(full(hardware)).toBeGreaterThanOrEqual(1);
  expect(full(hardware)).toBeLessThanOrEqual(4);
  expect(hardware.some((v, i) => v > blueprint[i]!)).toBe(true);
});

test('AC-15 themes: Blueprint draws its outlines and has square buttons', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async () => {
    const [atelier, blueprint] = await Promise.all(['atelier', 'blueprint'].map((n) => window.loadKit(n)));
    // Surface 240 × 160 at (80, 20), mid enter (frame 15) and settled: painted pixels, and the pixels along its four
    // edges (clear of the corners) whose color is not the fill's (the middle pixel's), i.e. under the outline.
    const outline = [atelier!, blueprint!].map((k) => {
      const s = k.open('Surface', 240, 160);
      s.settle();
      const edge = () => {
        const fill = s.pixel(200, 100);
        let n = 0;
        const outlined = (x: number, y: number) => (s.pixel(x, y).slice(0, 3).some((c, i) => Math.abs(c - fill[i]!) > 24) ? 1 : 0);
        for (let x = 90; x < 310; x++) n += outlined(x, 20) + outlined(x, 179);
        for (let y = 30; y < 170; y++) n += outlined(80, y) + outlined(319, y);
        return n;
      };
      const mid = s.fire('enter', 15).painted;
      const midEdge = edge();
      return { mid, midEdge, done: s.settle().painted, doneEdge: edge() };
    });
    // Button 120 × 40 at (140, 80): a pixel 1 px inside the corner of its body, past the focus ring gap (4).
    const b = blueprint!.open('Button', 120, 40);
    b.settle();
    return { outline, corner: b.pixel(141 + 4, 81 + 4) };
  });
  expect(errors).toEqual([]);
  const [atelier, blueprint] = r.outline as [typeof r.outline[0], typeof r.outline[0]];
  // Atelier fades the whole card in; Blueprint's outline is drawn along the edges as it fades, about half at frame 15.
  expect(atelier.mid).toBe(atelier.done);
  expect(blueprint.doneEdge).toBe(2 * 220 + 2 * 140);
  expect(blueprint.midEdge).toBeGreaterThan(0.25 * blueprint.doneEdge);
  expect(blueprint.midEdge).toBeLessThan(0.75 * blueprint.doneEdge);
  // Blueprint's buttons are square (radius 0): the body fills the corner.
  expect(r.corner[3]).toBe(255);
});

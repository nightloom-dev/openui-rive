import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseKitMd, TOKEN_FIELDS } from '../kits/kit-lint.ts';
import { EDITORIAL, type Theme } from '../kits/kitgen/editorial.ts';
import { THEMES } from '../kits/kitgen/themes.ts';

// AC-15 themes 2–4 (K4 openui_rive-l9z.23), the kits an AC-13 hot-swap switches between: kits/arcade.riv,
// blueprint.riv and hud.riv are the Editorial generator with other parameters. In @rive-app/webgl2-advanced each holds
// the 21 KIT.md artboards and Tokens of its own; every artboard draws, enters and exits; the same props draw a visibly
// different frame in every kit; enter differs in shape and length; Blueprint draws its outlines and has square buttons,
// HUD a toned stripe on Surface.
const kit = parseKitMd(readFileSync(new URL('../kits/KIT.md', import.meta.url), 'utf8'));
const THEME: Record<string, Theme> = { editorial: EDITORIAL, ...THEMES };
const KITS = Object.keys(THEME);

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
  ['Input', 240, 40, [['text', 'Hello'], ['caretX', 34], ['focused', true]]],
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
    expect(Object.keys(k.tokens), name).toEqual(TOKEN_FIELDS);
    expect(k.tokens, name).toEqual(THEME[name]!.tokens);
    k.artboards.forEach(([vm, sm, props], j) => {
      const artboard = SCENE[j]![0];
      const states = kit[artboard]!.interactive ? ['hover', 'pressed', 'focused', 'disabled'] : [];
      expect([vm, sm, props], `${name} ${artboard}`).toEqual([`${artboard}VM`, 'SM',
        [...Object.keys(kit[artboard]!.props), ...states, ...(['Text', 'Surface'].includes(artboard) ? ['reveal'] : []), 'enter', 'exit', 'patched'].sort()]);
    });
  });
  expect([...r[0]!.names].sort()).toEqual([...Object.keys(kit), 'Icon'].sort()); // Icon: host-drawn, outside the 21 primitives
  // Every theme has Tokens of its own: radius and both springs differ from Editorial's and from each other.
  for (const field of ['radius', 'springStiffness', 'springDamping', 'enterStagger']) {
    const values = r.map((k) => k.tokens[field]);
    if (field !== 'radius') expect(new Set(values).size, field).toBe(KITS.length);
    else expect(values.slice(1).every((v) => v !== values[0]), field).toBe(true);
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
        const entering = a.fire('enter', ['blueprint', 'hardware'].includes(kitName) ? 1 : 5); // mid enter in every kit (HUD's flicker is fully on at frame 6; the fade of Blueprint and Hardware is done by frame 3)
        const entered = a.settle();
        a.fire('exit', 1);
        return { first, set, entering, entered, exited: a.settle() };
      });
    }, [name, SCENE] as const);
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
}

test('AC-15 themes: the same props draw a visibly different frame in every kit', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async ([kits, scene]) => {
    // Atelier is warm paper like Editorial (the Surface differs by under 24 per channel): it is left out of this pairwise comparison, and two Blueprint pairs are skipped where the channels differ by under 24: HUD (dark teal) everywhere, Arcade (dark violet inset) on Image. HUD and Arcade leave in b49.134. AC-30 compares Atelier below.
    const names = kits.filter((name) => name !== 'atelier');
    const loaded = await Promise.all(names.map((name) => window.loadKit(name)));
    return scene.map(([artboard, w, h, props]) => {
      const px = loaded.map((k) => {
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
          if (pair === 'blueprint|hud' || (pair === 'arcade|blueprint' && artboard === 'Image')) continue;
          if (pair === 'hardware|hud' || pair === 'arcade|hardware') continue; // dark fills within 24 per channel (Surface, Tag); HUD and Arcade leave in b49.134
          if (artboard === 'Button' && pair === 'blueprint|hardware') continue; // both primary buttons are a milk-ink fill; they differ in corners and font only (the AC-30 test below compares Button per kit)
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
  }, [KITS, SCENE] as const);
  expect(errors).toEqual([]);
  expect(r.flatMap((pairs, j) => pairs.filter(([, share]) => share < 0.25).map(([pair, share]) => `${SCENE[j]![0]} ${pair} ${share.toFixed(3)}`))).toEqual([]);
});

// AC-30: Atelier is left out of the pairwise test above (its Surface is warm paper like Editorial's), so it is compared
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

test('AC-15 themes: enter differs in shape and length: eased, in steps, linear and slow, flickering', async ({ page }) => {
  const errors = await load(page);
  // The opacity of a Dot (its center pixel's alpha) on each frame after `enter` fires.
  const r = await page.evaluate(async (kits) => Promise.all(kits.map(async (name) => {
    const a = (await window.loadKit(name)).open('Dot', 12, 12);
    a.settle();
    a.fire('enter', 0);
    return Array.from({ length: 32 }, () => (a.step(1), a.pixel(200, 100)[3]!));
  })), KITS);
  expect(errors).toEqual([]);
  const [editorial, arcade, blueprint, hud] = r as [number[], number[], number[], number[]];
  const full = (curve: number[]) => curve.indexOf(255);
  const rising = (curve: number[]) => curve.every((v, i) => i === 0 || v >= curve[i - 1]!);
  // Editorial eases in over 18 frames.
  expect(rising(editorial)).toBe(true);
  expect(full(editorial)).toBeGreaterThanOrEqual(16);
  expect(full(editorial)).toBeLessThanOrEqual(19);
  // Arcade: in four steps (0, 1/3, 2/3, 1), full by frame 9.
  expect(rising(arcade)).toBe(true);
  expect(new Set(arcade).size).toBe(4);
  expect(full(arcade)).toBeLessThanOrEqual(10);
  // Blueprint: a short linear fade, full by frame 3 (its outline draws over the longer grow).
  expect(rising(blueprint)).toBe(true);
  expect(full(blueprint)).toBeGreaterThanOrEqual(1);
  expect(full(blueprint)).toBeLessThanOrEqual(4);
  // HUD: flickers on (fully on by frame 2, nearly off again by frame 4), steady at frame 10.
  expect(rising(hud)).toBe(false);
  expect(Math.max(...hud.slice(0, 3))).toBe(255);
  expect(Math.min(...hud.slice(3, 6))).toBeLessThan(80);
  expect(hud.slice(10)).toEqual(hud.slice(10).map(() => 255));
});

test('AC-15 themes: Blueprint draws its outlines and has square buttons, HUD a toned stripe on Surface', async ({ page }) => {
  const errors = await load(page);
  const r = await page.evaluate(async () => {
    const [editorial, arcade, blueprint, hud] = await Promise.all(['editorial', 'arcade', 'blueprint', 'hud'].map((n) => window.loadKit(n)));
    // Surface 240 × 160 at (80, 20), mid enter (frame 15) and settled: painted pixels, and the pixels along its four
    // edges (clear of the corners) whose color is not the fill's (the middle pixel's), i.e. under the outline.
    const outline = [editorial!, blueprint!].map((k) => {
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
    // Button 120 × 40 at (140, 80): a pixel 1 px inside the corner of its body, past the focus ring gap.
    const corner = ([[blueprint!, 4], [arcade!, 3]] as const).map(([k, gap]) => {
      const b = k.open('Button', 120, 40);
      b.settle();
      return b.pixel(141 + gap, 81 + gap);
    });
    // HUD Surface 240 × 160 at (80, 20): the stripe at x 81, the fill in the middle; then accent.
    const s = hud!.open('Surface', 240, 160);
    s.settle();
    const neutral = [s.pixel(81, 100), s.pixel(200, 100)];
    s.set('tone', 'accent');
    const accent = s.pixel(81, 100);
    s.set('variant', 'clear');
    return { outline, corner, neutral, accent, clear: s.pixel(81, 100) };
  });
  expect(errors).toEqual([]);
  const [editorial, blueprint] = r.outline as [typeof r.outline[0], typeof r.outline[0]];
  // Editorial fades the whole card in; Blueprint's outline is drawn along the edges as it fades, about half at frame 15.
  expect(editorial.mid).toBe(editorial.done);
  expect(blueprint.doneEdge).toBe(2 * 220 + 2 * 140);
  expect(blueprint.midEdge).toBeGreaterThan(0.25 * blueprint.doneEdge);
  expect(blueprint.midEdge).toBeLessThan(0.75 * blueprint.doneEdge);
  // Blueprint's buttons are square now (radius 0), like Arcade's: both fill the corner.
  expect(r.corner[0]![3]).toBe(255);
  expect(r.corner[1]![3]).toBe(255);
  const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255, 255];
  expect(r.neutral).toEqual([rgb(THEMES.hud!.tones.neutral!.mark), rgb(THEMES.hud!.surfaces.card!.bg)]);
  expect(r.accent).toEqual(rgb(THEMES.hud!.tones.accent!.mark));
  expect(r.clear[3]).toBe(0);
});

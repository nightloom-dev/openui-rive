// Kit.measure without Rive: greedy word wrap over `<kit>.metrics.json` advances (kits/kitgen/metrics.ts has the formula).
// Kerning (`kerning` of the metrics file, kits/kitgen/metrics.ts) is counted inside a word and a run; not across a
// space. textScale is not applied. Runs of spaces collapse to one and leading/trailing spaces are dropped (the runtime
// keeps them). A word wider than the box is cut by advances without kerning (the cut may be one character off the
// runtime's). A metrics file without `kerning` (a user kit) measures wide by the sum of the kerning.
import type { Kit } from '../../../contracts';
import { createDrawable } from './glyphs';

export interface KitMetrics {
  unitsPerEm: number;
  advances: Record<string, number>;
  fallback: number;
  /** Advance of the box the runtime draws for a character the font lacks (kitgen writes it; absent: `fallback`). */
  notdef?: number;
  /** Kerning classes, see Metrics.kerning in kits/kitgen/metrics.ts. */
  kerning?: { left: string[]; right: string[]; values: Record<string, number> };
  styles: Record<string, { size: number; lineHeight: number; firstLine: number }>;
  /** The monospace face of style `code` (a theme with `mono`): its own advances; absent: `code` uses the text face. */
  code?: { unitsPerEm: number; advances: Record<string, number>; fallback: number; notdef?: number };
}

// Core measures the text of a primitive other than Text in a style named after the primitive. A metrics file without
// that entry (a user kit dropped into the sandbox) gets the type style the kits draw the primitive in (RUN_STYLES in
// kits/kitgen/editorial.ts), not body: body is twice too small for Number and 14-33% too large for the rest.
const RUN_FALLBACK = new Map<string, string>([['Number', 'h1'], ['Tag', 'caption'], ['Fallback', 'caption'],
  ...['Button', 'Input', 'Toggle', 'Slider', 'Select', 'MenuItem', 'Tab'].map((n): [string, string] => [n, 'label'])]);

// The runtime shapes text at 2048 units per em whatever the font's own unitsPerEm: every advance is scaled to that
// grid with a 16.16 fixed-point multiplier (truncated) and rounded, then scaled by size / 2048. The plain sum of font
// advances is off by up to size / 4096 px per character, which is enough to make a text narrower than the runtime
// needs: caption "Apr" sums to 20.004 px and takes 20.0098. The truncated multiplier matters for a few advances
// (698 of 1000 is 1429, not the 1430 that rounding 1429.504 gives).
const SHAPING_UPM = 2048;
const scaled = (m: Pick<KitMetrics, 'unitsPerEm'>, adv: number) =>
  Math.floor((adv * Math.trunc((SHAPING_UPM * 65536) / m.unitsPerEm) + 32768) / 65536);
const shaped = (m: Pick<KitMetrics, 'unitsPerEm' | 'advances' | 'fallback'>, ch: string) => scaled(m, m.advances[ch] ?? m.fallback);

/** The face a style is drawn in: `code` has its own when the kit carries a monospace font. */
const faceOf = (m: KitMetrics, style: string): Pick<KitMetrics, 'unitsPerEm' | 'advances' | 'fallback' | 'notdef'> =>
  style === 'code' && m.code ? m.code : m;

const noKern = () => 0;

/** Kerning of the pair in shaping units (the runtime scales a kerning value like an advance). */
function createKern(m: KitMetrics): (a: string, b: string) => number {
  const k = m.kerning;
  if (!k) return noKern;
  const classes = (lists: string[]) => new Map(lists.flatMap((chars, i) => [...chars].map((c): [string, number] => [c, i])));
  const left = classes(k.left);
  const right = classes(k.right);
  return (a, b) => {
    const l = left.get(a);
    const r = right.get(b);
    return l === undefined || r === undefined ? 0 : scaled(m, k.values[`${l},${r}`] ?? 0);
  };
}

const styleOf = (m: KitMetrics, style: string) => {
  const own = (k: string | undefined) => (k !== undefined && Object.hasOwn(m.styles, k) ? m.styles[k] : undefined);
  return own(style) ?? own(RUN_FALLBACK.get(style)) ?? m.styles.body ?? Object.values(m.styles)[0];
};

/** Width in px of `raw` on one line as the kit draws it. Every character counts, spaces too: `measure` drops the
 * spaces a line breaker would, and an Input caret (KIT.md `caretX`) must move when a space is typed. */
export function createRunWidth(m: KitMetrics): (style: string, raw: string) => number {
  const drawables = new Map<object, (t: string) => string>();
  const kernOf = createKern(m);
  return (style, raw) => {
    const s = styleOf(m, style);
    const face = faceOf(m, style);
    const kern = face === m ? kernOf : noKern; // the monospace face is not kerned
    const drawable = drawables.get(face) ?? drawables.set(face, createDrawable(face.advances)).get(face)!;
    let units = 0;
    let prevBox = false; // the previous character is a box (a character the font lacks)
    let prev = '';
    for (const ch of drawable(raw)) {
      const has = Object.hasOwn(face.advances, ch);
      // U+FE0F and ZWJ after a box draw nothing; the box has its own, narrower advance than the metrics' widest.
      if (!has && prevBox && (ch === '\uFE0F' || ch === '\u200D')) continue;
      units += has ? shaped(face, ch) : scaled(face, face.notdef ?? face.fallback);
      if (has) units += kern(prev, ch);
      prev = has ? ch : '';
      prevBox = !has;
    }
    return s ? (units * s.size) / SHAPING_UPM : 0;
  };
}

export function createMeasure(m: KitMetrics): Kit['measure'] {
  const drawables = new Map<object, (t: string) => string>();
  const kernOf = createKern(m);
  return (style, raw, maxWidth) => {
    const face = faceOf(m, style);
    const kern = face === m ? kernOf : noKern;
    const drawable = drawables.get(face) ?? drawables.set(face, createDrawable(face.advances)).get(face)!;
    const text = drawable(raw); // what the host writes to the kit
    const s = styleOf(m, style);
    if (!s) return { w: 0, h: 0 };
    const adv = (ch: string) => (shaped(face, ch) * s.size) / SHAPING_UPM;
    const width = (t: string) =>
      [...t].reduce((a, ch, i, cs) => a + adv(ch) + (i ? (kern(cs[i - 1]!, ch) * s.size) / SHAPING_UPM : 0), 0);
    const space = adv(' ');
    let lines = 0;
    let w = 0;
    for (const para of text.split('\n')) {
      lines++;
      let cur = 0;
      for (const word of para.split(' ').filter(Boolean)) {
        // a word that fits kerned is not cut: the unkerned sum `fit` uses may be wider (Geist "Save" 31.47 kerned)
        for (const piece of width(word) <= maxWidth ? [word] : fit(word, maxWidth, adv)) {
          const pw = width(piece);
          if (cur > 0 && cur + space + pw > maxWidth) { w = Math.max(w, cur); lines++; cur = pw; }
          else cur += (cur > 0 ? space : 0) + pw;
        }
      }
      w = Math.max(w, cur);
    }
    return { w, h: s.firstLine + (lines - 1) * s.lineHeight };
  };
}

// A word wider than the box is cut by characters, as the runtime line breaker does.
function fit(word: string, max: number, adv: (c: string) => number): string[] {
  const out: string[] = [];
  let cur = '';
  let cw = 0;
  for (const ch of word) {
    if (cur && cw + adv(ch) > max) { out.push(cur); cur = ''; cw = 0; }
    cur += ch;
    cw += adv(ch);
  }
  return cur ? [...out, cur] : out;
}

/** Image.src streams in fragments: load only when it is unchanged since the previous frame, or the stream ended. */
export const imageReady = (prevSrc: string | undefined, src: string, ended: boolean): boolean =>
  src !== '' && (ended || src === prevSrc);

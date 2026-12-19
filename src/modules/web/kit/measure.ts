// Kit.measure without Rive: greedy word wrap over `<kit>.metrics.json` advances (kits/kitgen/metrics.ts has the formula).
// ponytail: kerning is not counted, so widths run about 1-2% too wide (Noto Sans keeps kerning in GPOS only); textScale is
// not applied either. Runs of spaces collapse to one and leading/trailing spaces are dropped (the runtime keeps them). Ceiling: a line that fits by <2% may wrap here; parse GPOS PairPos if layout needs it.
import type { Kit } from '../../../contracts';
import { createDrawable } from './glyphs';

export interface KitMetrics {
  unitsPerEm: number;
  advances: Record<string, number>;
  fallback: number;
  styles: Record<string, { size: number; lineHeight: number; firstLine: number }>;
}

// Core measures the text of a primitive other than Text in a style named after the primitive. A metrics file without
// that entry (a user kit dropped into the sandbox) gets the type style the kits draw the primitive in (RUN_STYLES in
// kits/kitgen/editorial.ts), not body: body is twice too small for Number and 14-33% too large for the rest.
const RUN_FALLBACK = new Map<string, string>([['Number', 'h1'], ['Tag', 'caption'], ['Fallback', 'caption'],
  ...['Button', 'Input', 'Toggle', 'Slider', 'Select', 'MenuItem', 'Tab'].map((n): [string, string] => [n, 'label'])]);

// The runtime shapes text at 2048 units per em whatever the font's own unitsPerEm: every advance is rounded to that
// grid, then scaled by size / 2048. The plain sum of font advances is off by up to size / 4096 px per character, which
// is enough to make a text narrower than the runtime needs: caption "Apr" sums to 20.004 px and takes 20.0098.
const SHAPING_UPM = 2048;

export function createMeasure(m: KitMetrics): Kit['measure'] {
  const drawable = createDrawable(m.advances);
  return (style, raw, maxWidth) => {
    const text = drawable(raw); // what the host writes to the kit
    const own = (k: string | undefined) => (k !== undefined && Object.hasOwn(m.styles, k) ? m.styles[k] : undefined);
    const s = own(style) ?? own(RUN_FALLBACK.get(style)) ?? m.styles.body ?? Object.values(m.styles)[0];
    if (!s) return { w: 0, h: 0 };
    const adv = (ch: string) => (Math.round(((m.advances[ch] ?? m.fallback) * SHAPING_UPM) / m.unitsPerEm) * s.size) / SHAPING_UPM;
    const width = (t: string) => [...t].reduce((a, ch) => a + adv(ch), 0);
    const space = adv(' ');
    let lines = 0;
    let w = 0;
    for (const para of text.split('\n')) {
      lines++;
      let cur = 0;
      for (const word of para.split(' ').filter(Boolean)) {
        for (const piece of fit(word, maxWidth, adv)) {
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

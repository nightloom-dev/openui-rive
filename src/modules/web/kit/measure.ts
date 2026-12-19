// Kit.measure without Rive: greedy word wrap over `<kit>.metrics.json` advances (kits/kitgen/metrics.ts has the formula).
// ponytail: kerning is not counted, so widths run about 1-2% too wide (Noto Sans keeps kerning in GPOS only); textScale is
// not applied either. Runs of spaces collapse to one and leading/trailing spaces are dropped (the runtime keeps them). Ceiling: a line that fits by <2% may wrap here; parse GPOS PairPos if layout needs it.
import type { Kit } from '../../../contracts';

export interface KitMetrics {
  unitsPerEm: number;
  advances: Record<string, number>;
  fallback: number;
  styles: Record<string, { size: number; lineHeight: number; firstLine: number }>;
}

export function createMeasure(m: KitMetrics): Kit['measure'] {
  return (style, text, maxWidth) => {
    const own = (k: string) => (Object.hasOwn(m.styles, k) ? m.styles[k] : undefined);
    // Core measures a Number node in the kit's `Number` style. A metrics file without it (a user kit dropped into the
    // sandbox) gets h1, the size the kits' Number artboard draws in (kits/kitgen/editorial.ts), not body: half the drawing.
    const s = own(style) ?? (style === 'Number' ? own('h1') : undefined) ?? m.styles.body ?? Object.values(m.styles)[0];
    if (!s) return { w: 0, h: 0 };
    const k = s.size / m.unitsPerEm;
    const adv = (ch: string) => (m.advances[ch] ?? m.fallback) * k;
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

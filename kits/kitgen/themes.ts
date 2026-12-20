// Themes (SPEC §6.4): the generator in theme.ts with other parameters, so a hot-swap changes colors, type,
// corners, outlines, the focus ring, the enter and exit motion and the Tokens springs, not only the palette.
// Fonts: Noto Sans; HUD also has JetBrains Mono for `code`; Atelier has Geist and JetBrains Mono, Blueprint JetBrains Mono, Hardware Martian Mono (ADR-0016).
import { atelier } from './kits/atelier/index.ts';
import { blueprint } from './kits/blueprint/index.ts';
import { hardware } from './kits/hardware/index.ts';
import { clear, PILL, TOGGLES, type Theme } from './theme.ts';

const type = (h1: number, h2: number, h3: number, body: number, caption: number, label: number, lead: number) => {
  const style = (size: number) => ({ size, lineHeight: size + lead });
  return { h1: style(h1), h2: style(h2), h3: style(h3), body: style(body), caption: style(caption),
    label: style(label), code: style(label) };
};
/** Square checkbox and switch; the radio stays round. */
const SQUARE_TOGGLES: Theme['toggles'] = { checkbox: [16, 0, 4, 8, 0], radio: [16, PILL, 5, 6, PILL],
  switch: [28, 0, 2, 12, 0] };

// Retro Arcade / CRT: neon on black, square corners, chunky 2 px purple outlines, a thick cyan focus ring. Motion in
// steps (hold keys): enter in four steps, Bars grow in blocks, Ghosts blink; switches snap (0 ms); a hard, bouncy spring.
const BLACK = 0xff000000;
const YELLOW = 0xffffd319;
const RED = 0xffff2e63;
const WHITE = 0xffffffff;
export const ARCADE: Theme = {
  type: type(36, 26, 20, 16, 12, 14, 4),
  tokens: { space: 8, radius: 0, textScale: 1, springStiffness: 420, springDamping: 18, enterStagger: 50 },
  ink: WHITE, paper: BLACK, line: 0xff7a3cff, muted: 0xffb8a8ff, shade: BLACK,
  tones: {
    neutral: { mark: 0xffb8a8ff, tint: 0xff2e1a66 }, accent: { mark: YELLOW, tint: 0xff5c4a00 },
    positive: { mark: 0xff3dff5a, tint: 0xff1f6b2a }, negative: { mark: RED, tint: 0xff6b1a2e },
    warning: { mark: 0xffff8a00, tint: 0xff6b3a00 },
  },
  surfaces: { card: { bg: BLACK, border: 2 }, panel: { bg: 0xff24124d, border: 0 }, inset: { bg: 0xff1a0d3d, border: 0 },
    modal: { bg: BLACK, border: 2 }, header: { bg: 0xff2e1760, border: 0 }, clear: { bg: clear(BLACK), border: 0 } },
  buttons: { primary: { bg: YELLOW, border: 0xfffff3b0, ink: BLACK }, secondary: { bg: BLACK, border: WHITE, ink: WHITE },
    tertiary: { bg: clear(BLACK), border: clear(BLACK), ink: YELLOW }, danger: { bg: RED, border: 0xffffb0c0, ink: BLACK } },
  veil: { hover: 0x33ffffff, pressed: 0x59000000 },
  focus: { color: 0xff22e4ff, width: 3, gap: 3 },
  border: 2, disabled: 0.35, barRadius: 0, toggles: SQUARE_TOGGLES,
  ghost: [0xff1a0d3d, 0xff3d2480],
  motion: { interpolation: 0, ease: [0.2, 0, 0, 1], enter: 12, fade: [[0, 0], [3, 0.34], [6, 0.67], [9, 1]],
    grow: [[0, 0.25], [3, 0.5], [6, 0.75], [9, 1]], exit: 8, fadeOut: [[0, 1], [4, 0.5], [8, 0]], switchMs: 0, pulse: 30,
    countUp: 0.3 },
};

// Blueprint (the design system "Blueprint Live": kits/kitgen/design/blueprint): milk ink lines on Prussian blue, square
// corners, 1 px lines, no shadows, glow or gradients. Cards are `surface-solid`, the amber accent stays on live data.
// Outlines draw themselves on enter (no scale, a short fade); a stiff wire spring (520/42, no overshoot), a short stagger.
// The grid, rulers, crosshair, pen, wet line, one-line digits and the pulse front are hero artboards (ADR-0014), not kitgen.
// Mapping: `paper` is the backdrop (the canvas), the card is `surface-solid`. Not in kitgen: the dashed rim of `inset`
// (a solid `line`), uppercase tracked `label` and button text (the text is as typed). One font file, JetBrains Mono (it is monospace: no separate `mono`).
const BP_BACKDROP = 0xff0b2f55;
const BP_CARD = 0xff09284a;
const BP_INK = 0xfff1f4ee;
const BP_ACCENT = 0xffffb224;
export const BLUEPRINT: Theme = {
  draw: blueprint,
  font: { file: 'jetbrains-mono/JetBrainsMono-Regular.ttf', name: 'JetBrainsMono-Regular' },
  type: { h1: { size: 28, lineHeight: 36 }, h2: { size: 18, lineHeight: 24 }, h3: { size: 15, lineHeight: 22 },
    body: { size: 13, lineHeight: 22 }, caption: { size: 11, lineHeight: 16 }, label: { size: 11, lineHeight: 16 },
    code: { size: 12, lineHeight: 20 } },
  tokens: { space: 8, radius: 0, textScale: 1, springStiffness: 520, springDamping: 42, enterStagger: 20 },
  // chart1 = accent; the rest apart by CIE L* (>= 8 pairwise), each >= 3:1 on the card
  chart: [BP_ACCENT, BP_INK, 0xffa3e8d8, 0xffb79cf2, 0xffe06a8c, 0xff4678b8],
  ink: BP_INK, paper: BP_BACKDROP, line: 0x80f1f4ee, muted: 0xff9bb2cb, shade: 0xff04162c,
  tones: {
    neutral: { mark: 0xff9bb2cb, tint: 0xff061f3b }, accent: { mark: BP_ACCENT, tint: 0xff3a4442 },
    positive: { mark: 0xff8ad4ff, tint: 0xff1e4467 }, negative: { mark: 0xffff7d6e, tint: 0xff303650 },
    warning: { mark: 0xffd9822b, tint: 0xff2a3645 },
  },
  surfaces: { card: { bg: BP_CARD, border: 1 }, panel: { bg: BP_CARD, border: 1 }, inset: { bg: 0xff061f3b, border: 1 },
    modal: { bg: BP_CARD, border: 1 }, header: { bg: BP_CARD, border: 1 }, clear: { bg: clear(BP_CARD), border: 0 } },
  buttons: { primary: { bg: BP_INK, border: clear(BP_INK), ink: BP_BACKDROP },
    secondary: { bg: clear(BP_CARD), border: 0xc7f1f4ee, ink: BP_INK },
    tertiary: { bg: clear(BP_CARD), border: clear(BP_CARD), ink: BP_INK },
    danger: { bg: 0xffff7d6e, border: clear(BP_CARD), ink: BP_BACKDROP } },
  veil: { hover: 0x14f1f4ee, pressed: 0x29f1f4ee },
  focus: { color: BP_INK, width: 1.5, gap: 4 },
  border: 1, disabled: 0.45, barRadius: 0, drawOutline: true, toggles: SQUARE_TOGGLES,
  ghost: [0xff0b2f55, 0xff123f6e],
  motion: { interpolation: 1, ease: [0.4, 0, 0.2, 1], enter: 24, fade: [[0, 0], [3, 1]], grow: [[0, 0], [24, 1]],
    exit: 12, fadeOut: [[0, 1], [12, 0]], switchMs: 120, pulse: 90, countUp: 0.5 },
};

// Tactical Sci-Fi HUD: cyan on dark teal, square hairline outlines with a toned stripe on the left of Surface,
// outlined buttons, an amber focus ring. Enter flickers like a target lock; fast switches, a stiff damped spring
// (no overshoot), a short stagger.
const TEAL = 0xff0a2a33;
const CYAN = 0xff21e0ff;
const ALERT = 0xffff4057;
const AMBER = 0xffffb21e;
export const HUD: Theme = {
  type: type(30, 22, 18, 14, 11, 12, 4),
  mono: { file: 'jetbrains-mono/JetBrainsMono-Regular.ttf', name: 'JetBrainsMono-Regular' },
  tokens: { space: 6, radius: 0, textScale: 1, springStiffness: 320, springDamping: 34, enterStagger: 15 },
  ink: 0xffd8f6ff, paper: TEAL, line: 0xff2a6a7a, muted: 0xff6fa8b8, shade: BLACK,
  tones: {
    neutral: { mark: 0xff6fa8b8, tint: 0xff0f3a45 }, accent: { mark: CYAN, tint: 0xff0a4250 },
    positive: { mark: 0xff3dffa2, tint: 0xff0a4a3a }, negative: { mark: ALERT, tint: 0xff4a1420 },
    warning: { mark: AMBER, tint: 0xff4a3510 },
  },
  surfaces: { card: { bg: TEAL, border: 1 }, panel: { bg: 0xff0b3038, border: 1 }, inset: { bg: 0xff03161b, border: 0 },
    modal: { bg: TEAL, border: 1 }, header: { bg: 0xff0e3a45, border: 0 }, clear: { bg: clear(TEAL), border: 0 } },
  buttons: { primary: { bg: 0x2621e0ff, border: CYAN, ink: CYAN }, secondary: { bg: clear(TEAL), border: 0xff2a6a7a, ink: 0xffd8f6ff },
    tertiary: { bg: clear(TEAL), border: clear(TEAL), ink: CYAN }, danger: { bg: 0x26ff4057, border: ALERT, ink: ALERT } },
  veil: { hover: 0x3321e0ff, pressed: 0x6621e0ff },
  focus: { color: AMBER, width: 1, gap: 2 },
  border: 1, disabled: 0.3, barRadius: 0, edge: 3, toggles: SQUARE_TOGGLES,
  ghost: [0xff0f3a45, 0xff1f6070],
  motion: { interpolation: 1, ease: [0.1, 0.9, 0.2, 1], enter: 12, fade: [[0, 0], [2, 1], [4, 0.15], [6, 1], [8, 0.4], [10, 1]],
    grow: [[0, 0], [8, 1]], exit: 8, fadeOut: [[0, 1], [2, 0.3], [4, 0.8], [8, 0]], switchMs: 80, pulse: 40, countUp: 0.4 },
};

// Atelier (the flagship, the design system "Atelier Live": kits/kitgen/design/atelier): warm paper, ink and one accent
// that stays on live data. Ink buttons, hairline cards, a 14 px card and 10 px controls, a solid accent focus ring 2 px
// wide and 2 px off the control. A soft Surface spring (150/13), a moderate stagger. The point field, the light, the
// pulses and the generation core are hero artboards (ADR-0014), not kitgen.
// Mapping: `paper` is the card/control fill (token `surface`), the backdrop is the page and not a kit color.
// Geist-Regular is the one weight (a .riv holds one text file); warning is not in the system: amber 5.7:1 on surface.
const A_SURFACE = 0xfffcfbf8;
const A_INSET = 0xffebe7dd;
const A_INK = 0xff17160f;
const A_ACCENT = 0xff2b4bf2;
const A_LINE = 0x1417160f; // ink at 8 %
const A_STRONG = 0x2917160f; // ink at 16 %
export const ATELIER: Theme = {
  draw: atelier,
  font: { file: 'geist/Geist-Regular.ttf', name: 'Geist-Regular' },
  mono: { file: 'jetbrains-mono/JetBrainsMono-Regular.ttf', name: 'JetBrainsMono-Regular' },
  type: { h1: { size: 32, lineHeight: 36 }, h2: { size: 20, lineHeight: 26 }, h3: { size: 16, lineHeight: 22 },
    body: { size: 14, lineHeight: 22 }, caption: { size: 12, lineHeight: 16 },
    // `label` is the text of the controls: the brand book sets button text in text-body, so 14/20 and not 12/16.
    label: { size: 14, lineHeight: 20 }, code: { size: 13, lineHeight: 20 } },
  tokens: { space: 8, radius: 14, textScale: 1, springStiffness: 150, springDamping: 13, enterStagger: 40 },
  chart: [A_ACCENT, 0xff081c34, 0xff20a2a2, 0xff5b2a9e, 0xffc4560e, 0xff353535],
  ink: A_INK, paper: A_SURFACE, line: A_LINE, muted: 0xff5f5d55, shade: 0xff3c2d14,
  tones: {
    neutral: { mark: 0xff5f5d55, tint: A_INSET }, accent: { mark: A_ACCENT, tint: 0xffdfe2f7 },
    positive: { mark: 0xff1b7049, tint: 0xffdde8df }, negative: { mark: 0xffb0351a, tint: 0xfff1dfd9 },
    warning: { mark: 0xff8a5a00, tint: 0xfff0e6d0 },
  },
  surfaces: { card: { bg: A_SURFACE, border: 1 }, panel: { bg: 0xfff3f0e9, border: 0 }, inset: { bg: A_INSET, border: 0 },
    modal: { bg: A_SURFACE, border: 1 }, header: { bg: 0xfff8f6f0, border: 0 }, clear: { bg: clear(A_SURFACE), border: 0 } },
  buttons: { primary: { bg: A_INK, border: clear(A_INK), ink: A_SURFACE },
    secondary: { bg: A_SURFACE, border: A_STRONG, ink: A_INK },
    tertiary: { bg: clear(A_SURFACE), border: clear(A_SURFACE), ink: A_INK },
    danger: { bg: 0xffb0351a, border: clear(A_SURFACE), ink: WHITE } },
  veil: { hover: 0x0f17160f, pressed: 0x2117160f },
  focus: { color: A_ACCENT, width: 2, gap: 4 },
  border: 1, disabled: 0.4, buttonRadius: 10, barRadius: 2, toggles: TOGGLES,
  ghost: [0xffebe7dd, 0xfff3f0e9],
  motion: { interpolation: 2, ease: [0.2, 0, 0, 1], enter: 24, fade: [[0, 0], [18, 1]], grow: [[0, 0], [24, 1]],
    exit: 12, fadeOut: [[0, 1], [12, 0]], switchMs: 120, pulse: 90, countUp: 0.6 },
};

// Hardware (the design system "Hardware Live": kits/kitgen/design/hardware): a dark tactile instrument. Graphite panels
// on a darker chassis, ink silkscreen, one orange accent only on live data; positive/warning/negative are LEDs (marks),
// their tints the -soft halos over the card. A 10 px module, 6 px keys, a tight spring with a micro rebound (the key
// material 1500/30), a 60 ms stagger, a 2 px ink focus ring 3 px off the control. "Liveliness" is fixed at 100 %: the
// motion numbers are the brand book's, there is no knob.
// Mapping: `paper` is the backdrop, the card is `surface`, `inset` the glass. `secondary` is the `key` fill.
// Not in kitgen (recorded): the key's side wall and travel (2.6 px), the two-layer black shadows, uppercase and tracked
// `label`/`h1`/`h2`, the narrow 87.5 % / 75 % cut. One font file, Martian Mono Narrow Medium, for every style and for
// `code` (no second font: a FontAsset cannot be keyed, so body in Geist would need a text run per style; see KIT.md). The segment digits,
// the oscilloscope, the chassis traces, the lamp and the sheen are hero artboards (ADR-0014), the sound §4.5.3.
const HW_BACKDROP = 0xff0e0f10;
const HW_CARD = 0xff1b1c1e;
const HW_INSET = 0xff070808;
const HW_KEY = 0xff2a2b2e;
const HW_INK = 0xffecebe6;
const HW_ON_INK = 0xff131415;
const HW_ACCENT = 0xffff7a1a;
const HW_NEGATIVE = 0xffff2e4d;
export const HARDWARE: Theme = {
  draw: hardware,
  font: { file: 'martian-mono/MartianMono-NrMd.ttf', name: 'MartianMono-NrMd' },
  type: { h1: { size: 28, lineHeight: 34 }, h2: { size: 16, lineHeight: 24 }, h3: { size: 14, lineHeight: 22 },
    body: { size: 14, lineHeight: 22 }, caption: { size: 11, lineHeight: 16 }, label: { size: 11, lineHeight: 16 },
    code: { size: 12, lineHeight: 18 } },
  tokens: { space: 8, radius: 10, textScale: 1, springStiffness: 1500, springDamping: 30, enterStagger: 60 },
  // chart1 = accent; the rest apart by CIE L* (>= 8 pairwise), each >= 3:1 on the inset glass and the card
  chart: [HW_ACCENT, HW_INK, 0xff84e0ec, 0xffc3b0fa, 0xff5a8ae0, 0xff4372cc],
  ink: HW_INK, paper: HW_BACKDROP, line: 0x24ecebe6, muted: 0xffa4a39d, shade: 0xff000000,
  tones: {
    neutral: { mark: 0xffa4a39d, tint: HW_INSET }, accent: { mark: HW_ACCENT, tint: 0xff402b1d },
    positive: { mark: 0xff36d399, tint: 0xff1f3932 }, negative: { mark: HW_NEGATIVE, tint: 0xff401f26 },
    warning: { mark: 0xffffd21f, tint: 0xff40391e },
  },
  surfaces: { card: { bg: HW_CARD, border: 0 }, panel: { bg: HW_CARD, border: 0 }, inset: { bg: HW_INSET, border: 0 },
    modal: { bg: HW_CARD, border: 1 }, header: { bg: HW_CARD, border: 0 }, clear: { bg: clear(HW_CARD), border: 0 } },
  buttons: { primary: { bg: HW_INK, border: clear(HW_INK), ink: HW_ON_INK },
    secondary: { bg: HW_KEY, border: clear(HW_KEY), ink: HW_INK },
    tertiary: { bg: clear(HW_CARD), border: 0x0fffffff, ink: HW_INK },
    danger: { bg: HW_NEGATIVE, border: clear(HW_NEGATIVE), ink: HW_ON_INK } },
  veil: { hover: 0x14ffffff, pressed: 0x40000000 },
  focus: { color: HW_INK, width: 2, gap: 5 },
  border: 1, disabled: 0.4, buttonRadius: 6, barRadius: 3, toggles: TOGGLES,
  ghost: [0xff131415, 0xff2a2b2e],
  motion: { interpolation: 2, ease: [0.2, 0, 0, 1], enter: 12, fade: [[0, 0], [3, 1]], grow: [[0, 0], [12, 1]],
    exit: 6, fadeOut: [[0, 1], [6, 0]], switchMs: 60, pulse: 72, countUp: 0.4 },
};

/** kits/<name>.riv → its theme. */
export const THEMES: Record<string, Theme> = { arcade: ARCADE, blueprint: BLUEPRINT, hud: HUD, atelier: ATELIER, hardware: HARDWARE };

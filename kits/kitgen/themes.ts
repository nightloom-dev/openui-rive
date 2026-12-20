// Themes 2–4 (SPEC §6.4): the Editorial generator with other parameters, so a hot-swap changes colors, type,
// corners, outlines, the focus ring, the enter and exit motion and the Tokens springs, not only the palette.
// Fonts: Noto Sans; HUD also has JetBrains Mono for `code` (ADR-0016).
import { clear, EDITORIAL, PILL, type Theme } from './editorial.ts';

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

// Studio Blueprint: white lines on blueprint blue; card outlines draw themselves on enter, pill buttons (the
// secondary one an outline), a thin focus ring with a wider gap, smaller technical type. Slow linear motion, a soft
// spring, a long stagger.
const BLUE = 0xff123f86;
const CHALK = 0xfff2f6ff;
const ICE = 0xff9be8ff;
const SALMON = 0xffff8a7a;
export const BLUEPRINT: Theme = {
  type: type(28, 22, 18, 15, 11, 13, 6),
  tokens: { space: 10, radius: 4, textScale: 1, springStiffness: 90, springDamping: 20, enterStagger: 70 },
  ink: CHALK, paper: BLUE, line: 0xff8fb0e6, muted: 0xffa9c0e8, shade: 0xff06173a,
  tones: {
    neutral: { mark: 0xffa9c0e8, tint: 0xff1d4c96 }, accent: { mark: ICE, tint: 0xff215a9e },
    positive: { mark: 0xff7dffc4, tint: 0xff1c5a7e }, negative: { mark: SALMON, tint: 0xff4a3c80 },
    warning: { mark: 0xffffd479, tint: 0xff3f5080 },
  },
  surfaces: { card: { bg: BLUE, border: 1 }, panel: { bg: 0xff0f3778, border: 1 }, inset: { bg: 0xff0b2d66, border: 0 },
    modal: { bg: BLUE, border: 1.5 }, header: { bg: 0xff17498f, border: 1 }, clear: { bg: clear(BLUE), border: 0 } },
  buttons: { primary: { bg: CHALK, border: clear(CHALK), ink: BLUE }, secondary: { bg: clear(BLUE), border: CHALK, ink: CHALK },
    tertiary: { bg: clear(BLUE), border: clear(BLUE), ink: ICE }, danger: { bg: SALMON, border: clear(SALMON), ink: BLUE } },
  veil: { hover: 0x26ffffff, pressed: 0x4dffffff },
  focus: { color: ICE, width: 1.5, gap: 4 },
  border: 1, disabled: 0.45, buttonRadius: PILL, barRadius: 1, drawOutline: true, toggles: EDITORIAL.toggles,
  ghost: [0xff1d4c96, 0xff2a5aa8],
  motion: { interpolation: 1, ease: [0.4, 0, 0.2, 1], enter: 30, fade: [[0, 0], [30, 1]], grow: [[0, 0], [30, 1]],
    exit: 18, fadeOut: [[0, 1], [18, 0]], switchMs: 250, pulse: 120, countUp: 0.6 },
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

/** kits/<name>.riv → its theme. */
export const THEMES: Record<string, Theme> = { arcade: ARCADE, blueprint: BLUEPRINT, hud: HUD };

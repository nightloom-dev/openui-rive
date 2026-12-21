// Surface.pulse (ADR-0021 п.5, KIT.md): the host fires it when an impulse's wave reaches the card. Each kit answers in
// its own material (kits/kitgen/design/<kit>/showcase): Atelier's paper lights up along its contour, Blueprint's sheet
// gets a run of dashes along it, Hardware's module dims for a moment (a sag of the supply; its LED's flare is the
// look's own `pulse`, materials.ts). The answer is drawn on a layer over the card.
import { clear, K, type Ctx, type Draw, type Track } from './draw.ts';
import { dashed } from './effects.ts';
import { defs } from './riv.ts';

/** Draws the answer on `over` (a layout over the whole card) and returns its tracks. */
type Answer = (c: Ctx, over: number) => Track[];

/** `draw` of a Surface with an answer to `pulse`, played with the look's own `pulse` tracks. `radius`: the corners of
 * the layer over the card (Tokens.radius). */
export const withPulse = (draw: Draw, answer: Answer, radius?: number): Draw => (c) => {
  const look = draw(c);
  // The card's root lays out in a row: the layer is as wide as the root and pulled back over it by its own width, so
  // it takes no room and lies over everything the card drew before it.
  const over = c.layout('pulse', look.root, { layoutHeightScaleType: 1, widthUnitsValue: 2, marginLeft: -100,
    marginLeftUnitsValue: 2, cornerRadiusTL: radius ?? c.th.tokens.radius }, { width: 100 });
  return { ...look, pulse: [...(look.pulse ?? []), ...answer(c, over)] };
};

const color = (object: number, ...frames: [number, number][]): Track => ({ object, key: K.color, field: 'color', frames });

/** Atelier: the accent runs bright around the contour and fades (corners follow Tokens.radius, as the paper's do). */
export const light: Answer = (c, over) => {
  c.token(K.radius, 'radius');
  const { color: ink } = c.stroke(over, clear(c.ACCENT), 3); // half of it inside the artboard
  return [color(ink, [0, clear(c.ACCENT)], [5, c.ACCENT], [42, clear(c.ACCENT)])];
};

/** Blueprint: dashes in the line's ink run along the contour and fade. */
export const dashes: Answer = (c, over) => {
  const { stroke, color: ink } = c.stroke(over, clear(c.INK), 2);
  const run = dashed(c.f, stroke, [6, 6]);
  return [color(ink, [0, clear(c.INK)], [4, c.INK], [24, c.INK], [40, clear(c.INK)]),
    { object: run, key: defs.DashPath.props.offset[0], field: 'double', frames: [[0, 0], [40, -48]] }];
};

/** Hardware: the module's face, its LEDs and displays dim under a dark veil and come back. */
export const sag: Answer = (c, over) => {
  const veil = c.fill(over, clear(0xff000000));
  return [color(veil, [0, clear(0xff000000)], [5, 0x4d000000], [34, clear(0xff000000)])];
};

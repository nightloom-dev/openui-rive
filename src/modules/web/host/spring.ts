// Rect spring (SPEC §6.1): a kept key moving to a new rect glides there instead of jumping.
import type { KitTokens, Rect } from '../../../contracts';

export type SpringTokens = Pick<KitTokens, 'springStiffness' | 'springDamping'>;

const FIELDS = ['x', 'y', 'w', 'h'] as const;
const STEP = 1 / 240; // s; semi-implicit Euler is stable while STEP·√stiffness < 2
const REST = 0.01; // px and px/s: below this the spring snaps to its target

/**
 * Moves `at` toward `to` by `dt` seconds: one damped spring (mass 1) per field, `v` holds the velocities between
 * calls. Returns false at rest, where `at` equals `to`. A gap over 1 s (a hidden tab) ends the motion.
 */
export function stepSpring(at: Rect, v: Rect, to: Rect, dt: number, { springStiffness: k, springDamping: c }: SpringTokens): boolean {
  const n = dt > 1 ? 0 : Math.ceil(dt / STEP);
  let moving = false;
  for (const f of FIELDS) {
    let x = at[f] - to[f];
    let u = v[f];
    for (let i = 0; i < n && (x || u); i++) {
      u += (-k * x - c * u) * (dt / n);
      x += u * (dt / n);
    }
    if (dt > 1 || (Math.abs(x) < REST && Math.abs(u) < REST)) x = u = 0;
    else moving = true;
    at[f] = to[f] + x;
    v[f] = u;
  }
  return moving;
}

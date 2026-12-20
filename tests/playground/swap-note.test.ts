import { describe, expect, it } from 'vitest';
import { KIT_PRIMITIVES } from '../../src/contracts';
import { swapNote } from '../../playground/swap-note';

describe('swapNote', () => {
  it('does not call the kit Icon artboard skipped', () => {
    expect(swapNote('atelier', 'blueprint', new Set([...KIT_PRIMITIVES, 'Icon']), 12.4))
      .toBe('atelier: 21/21 KIT.md artboards · swap 12 ms');
  });
  it('names the missing primitives and the artboards the host does not draw', () => {
    const names = new Set([...KIT_PRIMITIVES.filter((p) => p !== 'Slider' && p !== 'Tab'), 'Icon', 'Logo']);
    expect(swapNote('my.riv', 'blueprint', names, 3)).toBe('my.riv: 19/21 KIT.md artboards · from blueprint: Slider, Tab · skipped: Logo · swap 3 ms');
  });
});

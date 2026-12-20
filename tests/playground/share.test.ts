import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';
import { parseShare, shareHash } from '../../playground/share';

describe('share hash', () => {
  it('round-trips scenario, kit and state', () => {
    const state = { name: 'Ann & Co', n: 3, on: true };
    expect(parseShare(shareHash({ scenario: 'q4-revenue', kit: 'blueprint', state }))).toEqual({ scenario: 'q4-revenue', kit: 'blueprint', state });
  });
  it('broken or foreign hash gives no state', () => {
    expect(parseShare('')).toEqual({ scenario: undefined, kit: undefined, state: {} });
    expect(parseShare('#context=%7Bnope').state).toEqual({});
  });
  it('state of a link restores into a fresh Core', () => {
    const src = 'root = Stack([f])\n$name = "a"\nf = Input("name", $name)';
    const a = createCore();
    a.push(src); a.end();
    a.restoreState({ $name: 'Bob' });
    const b = createCore();
    b.push(src); b.end();
    b.restoreState(parseShare(shareHash({ scenario: 's', kit: 'k', state: a.state() })).state);
    expect(b.state()).toEqual(a.state());
    expect(b.state()).toMatchObject({ $name: 'Bob' });
  });
});

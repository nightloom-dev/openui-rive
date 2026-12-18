import { describe, expect, it } from 'vitest';
import { cut, streamCheck } from './ac4';

describe('ghosts: key order with forward references', () => {
  it('Form with forward-ref buttons preserves key order', () => {
    const p = 'root = Stack([Form("f2", b4, []), Form("f9", b11, [])])\nb11 = Buttons([Button("a")])\nb4 = Buttons([Button("b")])\n';
    expect(streamCheck(p, cut(p, 1), { ghosts: true }).viol).toEqual([]);
  });
});

describe('ghosts: malformed statement for referenced symbol', () => {
  it('t9 =) TextCon: t9 ghost stays until end()', () => {
    const p = 'root = Stack([t9, t8])\nt9 =) TextCon\nt8 = TextContent("a")\n';
    expect(streamCheck(p, cut(p, 1), { ghosts: true }).viol).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { cut, streamCheck } from './ac4';

describe('ghosts: порядок ключей при forward-ссылке (b49.9)', () => {
  it('Form с forward-кнопками: порядок появившихся ключей не меняется', () => {
    const p = 'root = Stack([Form("f2", b4, []), Form("f9", b11, [])])\nb11 = Buttons([Button("a")])\nb4 = Buttons([Button("b")])\n';
    expect(streamCheck(p, cut(p, 1), { ghosts: true }).viol).toEqual([]);
  });
});

describe('ghosts: битый statement ссылки (b49.15)', () => {
  it('t9 =) TextCon: призрак t9 держится до end()', () => {
    const p = 'root = Stack([t9, t8])\nt9 =) TextCon\nt8 = TextContent("a")\n';
    expect(streamCheck(p, cut(p, 1), { ghosts: true }).viol).toEqual([]);
  });
});

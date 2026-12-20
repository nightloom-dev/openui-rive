import { describe, expect, it } from 'vitest';
import { cut, streamCheck } from './ac4';

// b49.13: призрак s/~ghost сменяется призраками внуков (s = Stack([actions]), actions из неразрешённых ссылок)
describe('AC-4: призрак сменяется призраками потомков', () => {
  const progs = [
    'root = Stack([s])\nactions = Stack([b1, b2])\ns = Stack([actions])\n',
    'root = Stack([f])\nactions = Buttons([b1, b2])\nf = Form("f", actions, [x])\n',
  ];
  for (const p of progs) it(p.split('\n')[2]!, () => {
    for (const n of [1, 3]) expect(streamCheck(p, cut(p, n), { ghosts: true }).viol).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';
import { cut, streamCheck } from './ac4';

const two = 'root = Carousel([s1, [TextContent("y")]])\ns1 = cont\ncont = [TextContent("x"), b]\nb = TextContent("B")\n';
const three = 'root = Carousel([[TextContent("w")], s2, [TextContent("z")]])\ns2 = cont\ncont = [TextContent("y"), b]\nb = TextContent("B")\n';
const lead = 'root = Carousel([s1, [b, TextContent("y")]])\ns1 = [TextContent("x")]\nb = TextContent("B")\n'; // в показанный слайд позже приходит новый первый элемент

describe('Carousel в стриме: показанный слайд не перехватывается ранним (AC-4)', () => {
  for (const [name, p] of [['два, выброшен первый', two], ['три, выброшен средний', three], ['первый элемент слайда приходит позже', lead]] as const) {
    for (const ghosts of [true, false]) for (const n of [1, 7]) it(`${name}, ghosts ${ghosts}, чанки по ${n}`, () => {
      const r = streamCheck(p, cut(p, n), { ghosts });
      expect(r.viol).toEqual([]);
      expect(r.final).toEqual(r.ref);
    });
  }

  it('после end() без листания показан первый слайд (стрим по символу)', () => {
    const c = createCore();
    for (const ch of two) { c.push(ch); c.layout(400); }
    c.end();
    const texts = c.layout(400).nodes.map((n) => n.props.text);
    expect(texts).toContain('x');
    expect(texts).not.toContain('y');
  });

  it('призрак слайда-ссылки не рисуется в показанном литеральном слайде: y не прыгает (K2)', () => {
    for (const p of [two, `root = Stack([Carousel([s1, [TextContent("y")]])])\ns1 = cont\ncont = [TextContent("x"), b]\nb = TextContent("B")\n`]) {
      for (const n of [1, 7]) {
        const r = streamCheck(p, cut(p, n));
        expect(r.viol).toEqual([]);
        expect(r.maxUp).toBe(0);
      }
    }
  });
});

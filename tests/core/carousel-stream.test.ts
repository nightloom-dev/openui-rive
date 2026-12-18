import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';
import { cut, streamCheck } from './ac4';

const two = 'root = Carousel([s1, [TextContent("y")]])\ns1 = cont\ncont = [TextContent("x"), b]\nb = TextContent("B")\n';
const three = 'root = Carousel([[TextContent("w")], s2, [TextContent("z")]])\ns2 = cont\ncont = [TextContent("y"), b]\nb = TextContent("B")\n';
const lead = 'root = Carousel([s1, [b, TextContent("y")]])\ns1 = [TextContent("x")]\nb = TextContent("B")\n'; // a new first element arrives later in the currently shown slide
const dup = 'root = Carousel([s1, [hdr, TextContent("y")]])\nhdr = TextContent("H")\ns1 = cont\ncont = [hdr, TextContent("x")]\n'; // both slides share hdr as their first element: keysOf produces hdr and hdr~2
const rep = 'root = Carousel([s1, [hdr, TextContent("y")]])\nhdr = TextContent("H")\ns1 = cont\ncont = [hdr, hdr, hdr]\n';
const hdrFirst = 'hdr = TextContent("H")\nroot = Carousel([s1, [hdr, TextContent("y")]])\ns1 = cont\ncont = [hdr, TextContent("x")]\n';
const each = 'root = Carousel(@Each(rows, "r", [TextContent(r)]))\nrows = ["a", "b"]\n';

describe('Carousel in stream: displayed slide is not preempted by an earlier one', () => {
  for (const [name, p] of [['two, first omitted', two], ['three, middle omitted', three], ['first slide item arrives later', lead], ['same first element across slides', dup], ['repeated single id', rep], ['hdr defined first', hdrFirst], ['@Each (tie)', each]] as const) {
    for (const ghosts of [true, false]) for (const n of [1, 7]) it(`${name}, ghosts ${ghosts}, chunks of ${n}`, () => {
      const r = streamCheck(p, cut(p, n), { ghosts });
      expect(r.viol).toEqual([]);
      expect(r.final).toEqual(r.ref);
    });
  }

  it('after end() without navigation the first slide is shown (char-by-char stream)', () => {
    const c = createCore();
    for (const ch of two) { c.push(ch); c.layout(400); }
    c.end();
    const texts = c.layout(400).nodes.map((n) => n.props.text);
    expect(texts).toContain('x');
    expect(texts).not.toContain('y');
  });

  it('forward-ref slide ghost is not drawn inside the shown literal slide: y does not jump', () => {
    for (const p of [two, `root = Stack([Carousel([s1, [TextContent("y")]])])\ns1 = cont\ncont = [TextContent("x"), b]\nb = TextContent("B")\n`]) {
      for (const n of [1, 7]) {
        const r = streamCheck(p, cut(p, n));
        expect(r.viol).toEqual([]);
        expect(r.maxUp).toBe(0);
      }
    }
  });

  it('navigation: prev on `cont = [` (empty slide), next on `cont = [h` — keeps showing slide y as hdr/hdr~2 keys shift', () => {
    const at = (t: string) => dup.indexOf(t) + t.length;
    const c = createCore({ ghosts: false });
    const click = (b: string) => { const k = c.layout(400).nodes.find((n) => n.key.endsWith(`/bar/${b}`))?.key; if (k) c.dispatch({ type: 'click', key: k }); };
    const lost: number[] = [];
    for (let i = 1; i <= dup.length; i++) {
      c.push(dup[i - 1]!);
      if (i === at('cont = [')) click('prev');
      if (i === at('cont = [h')) click('next');
      if (i >= at('cont = [h') && !c.layout(400).nodes.some((n) => n.props.text === 'y')) lost.push(i);
    }
    expect(lost).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';
import { cut, streamCheck } from './ac4';

const two = 'root = Stack([tabs])\ntabs = Tabs([t1, t2])\nt1 = TabItem("a", "A", cont)\nt2 = TabItem("b", "B", [TextContent("y")])\ncont = [TextContent("x"), b]\nb = TextContent("B")\n';
const three = 'root = Stack([tabs])\ntabs = Tabs([t1, t2, t3])\nt1 = TabItem("a", "A", [TextContent("x")])\nt2 = TabItem("b", "B", cont)\nt3 = TabItem("c", "C", [TextContent("z")])\ncont = [TextContent("y"), b]\nb = TextContent("B")\n';

describe('Tabs in stream: active tab does not switch when an earlier tab resolves', () => {
  for (const [name, p] of [['two, first omitted', two], ['three, middle omitted', three]] as const) {
    for (const n of [1, 7]) it(`${name}, chunks of ${n}`, () => {
      const r = streamCheck(p, cut(p, n));
      expect(r.viol).toEqual([]);
      expect(r.final).toEqual(r.ref);
    });
  }

  it('after end() without click, first tab becomes active (second was held during stream)', () => {
    const c = createCore();
    for (const ch of two) { c.push(ch); c.layout(400); }
    c.end();
    expect(c.layout(400).nodes.filter((n) => n.primitive === 'Tab').map((n) => n.props.active)).toEqual([true, false]);
  });
});

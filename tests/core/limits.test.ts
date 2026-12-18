// Resilience: host survives any input. A depth-limit regression crashes Yoga wasm for the whole process (memory access out of bounds),
// so these tests live in a dedicated file isolated by vitest to avoid impacting sibling suites.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { finishPlan } from '../../src/modules/core/scene/ghosts';
import { cut, streamCheck } from './ac4';
import { registry } from '../../src/modules/core/components/index';

const LIMIT = 200; // MAX_DEPTH in layout.ts and MAX_EL_DEPTH in render.ts
const stack = (n: number) => 'root = ' + 'Stack(['.repeat(n) + 'TextContent("x")' + '])'.repeat(n);
const card = (n: number) => 'root = ' + 'Card(['.repeat(n) + 'TextContent("x")' + '])'.repeat(n);
const tabs = (n: number) => 'root = ' + 'Tabs([TabItem("a","a",['.repeat(n) + 'TextContent("x")' + ']),TabItem("b","b",[])])'.repeat(n);
const mixed = (n: number) => 'root = ' + 'Stack([TextContent("t"),Card(['.repeat(n / 2) + 'TextContent("x")' + ')])'.repeat(n / 2);
const chain = (n: number) => ['root = Stack([a0])'].concat(Array.from({ length: n }, (_, i) => `a${i} = Stack([a${i + 1}])`), 'a' + n + ' = TextContent("x")');
const prims = (s: Scene, p: string) => s.nodes.filter((n) => n.primitive === p);
const hello = () => {
  const c = createCore();
  c.reset('root = Stack([TextContent("hello")])');
  expect(prims(c.layout(800), 'Text').map((n) => n.props.text)).toEqual(['hello']);
};
const deepErr = (c: ReturnType<typeof createCore>) => c.errors().filter((e) => e.code === 'max-depth');

function expectCut(c: ReturnType<typeof createCore>) {
  const s = c.layout(800);
  expect(sceneProblems(s)).toEqual([]);
  // at 1999 levels lang-core hits stack overflow (parse-exception): host stays alive and error is reported
  if (c.errors().some((e) => e.code === 'parse-exception')) return;
  expect(prims(s, 'Fallback').length).toBeGreaterThan(0);
  expect(c.errors()).toEqual([expect.objectContaining({ code: 'max-depth', message: expect.stringContaining('too deep') })]);
}

describe('depth limit (a)', () => {
  for (const n of [499, 1000, 1999]) {
    it(`Stack ${n}: reset`, () => {
      const c = createCore();
      c.reset(stack(n));
      expectCut(c);
      hello();
    });
    it(`Stack ${n}: chunked push + end`, () => {
      const c = createCore(), p = stack(n);
      for (let i = 0; i < p.length; i += 997) { c.push(p.slice(i, i + 997)); c.layout(800); expect(c.errors()).toEqual([]); }
      c.end();
      expectCut(c);
      hello();
    }, 60_000); // ~0.5s standalone; can exceed 5s under heavy parallel load
  }
});

describe('other nesting shapes (b)', () => {
  it('1000-statement ref chain, pushed one line at a time with layout after each', () => {
    const c = createCore();
    for (const line of chain(1000)) { c.push(line + '\n'); c.layout(800); }
    expect(c.errors()).toEqual([]);
    c.end();
    expectCut(c);
    hello();
  }, 60_000); // 1000 layouts of a growing chain: quadratic, ~4s unloaded
  for (const [name, make] of [['Card in Card', card], ['Tabs in Tabs', () => tabs(240) /* 960 brackets < 1000 */], ['mixed with texts', mixed]] as const) {
    it(name, () => {
      const c = createCore();
      c.reset(make(2 * LIMIT));
      expectCut(c);
      hello();
    });
  }
  it('cyclic references: lang-core handles them and layout never throws', () => {
    for (const p of ['root = Stack([root])', Array.from({ length: 1000 }, (_, i) => `a${i} = Stack([a${(i + 1) % 1000}])`).concat('root = a0').join('\n')]) {
      const c = createCore();
      c.reset(p);
      expect(sceneProblems(c.layout(800))).toEqual([]);
      c.errors();
    }
    hello();
  });
});

describe('boundary (c)', () => {
  // n nested Stacks + TextContent: 198 pass, 199 is the first cutoff (TextContent adds 2 VNode levels — column '' and leaf Text: n Stacks = n+2 levels, cutting Text at level 201)
  it('198 nested Stacks are not cut off', () => {
    const c = createCore();
    c.reset(stack(LIMIT - 2));
    const s = c.layout(800);
    expect(prims(s, 'Fallback')).toEqual([]);
    expect(prims(s, 'Text')).toHaveLength(1);
    expect(c.errors()).toEqual([]);
  });
  it('199 nested Stacks trigger cutoff', () => {
    const c = createCore();
    c.reset(stack(LIMIT - 1));
    expect(prims(c.layout(800), 'Fallback')).toHaveLength(1);
    expect(deepErr(c)).toHaveLength(1);
  });
  it('normal depth of 40 is unaffected', () => {
    const c = createCore();
    c.reset(stack(40));
    expect(prims(c.layout(800), 'Fallback')).toEqual([]);
    expect(c.errors()).toEqual([]);
  });
});

describe('streaming (d)', () => {
  for (const [n, size] of [[199, 1], [200, 1], [499, 7]] as const) it(`depth ${n}, chunks of ${size}: 0 stability violations, final matches reset`, () => {
    const p = stack(n);
    const r = streamCheck(p, cut(p, size)); // 499 uses chunk size 7 because layout at that depth is expensive
    expect(r.viol).toEqual([]);
    expect(r.final).toEqual(r.ref);
    expectCut(r.core);
  }, 120_000);
  // smoke test: deterministic finishPlan test below guards recursion; layout every 50th chunk for speed
  it('Stack x1999, chunks of 7, layout every 50th: never throws', () => {
    const p = stack(1999), c = createCore();
    cut(p, 7).forEach((ch, i) => { c.push(ch); if (i % 50 === 0) expect(() => c.layout(800)).not.toThrow(); });
    c.end();
    expect(() => c.layout(800)).not.toThrow();
  }, 120_000);
  it('finishPlan: 5000-level element tree does not overflow the stack', () => {
    let root: unknown = { type: 'element', typeName: 'TextContent', props: {}, partial: false, componentId: 'leaf' };
    for (let i = 0; i < 5000; i++) root = { type: 'element', typeName: 'Stack', props: { children: [root] }, partial: false, componentId: `s${i}` };
    const plan = { slots: new Map([['x:children', [{ ref: 'x', kind: 'block', at: 0 }]]]), lost: [], seen: new Set<string>(), live: new Set<string>(), holders: new Map<string, string>(), order: new Map(), drawn: new Set<string>(), rendered: new Set<string>(), used: new Set<string>() };
    expect(() => finishPlan(plan as never, root as never)).not.toThrow();
  });
});

describe('Fallback key', () => {
  const key = (c: ReturnType<typeof createCore>) => prims(c.layout(800), 'Fallback').map((n) => n.key);
  for (const [n, k] of [[200, 'root.199'], [199, 'root.198/0']] as const) {
    it(`${n} Stacks: key ${k} matches between reset and whole push + end`, () => {
      const a = createCore(); a.reset(stack(n));
      const b = createCore(); b.push(stack(n)); b.end();
      expect(key(a)).toEqual([k]);
      expect(key(b)).toEqual([k]);
    });
  }
});

describe('depth counter and error deduplication', () => {
  afterEach(() => vi.restoreAllMocks());
  it('max-depth is reported once regardless of how many nodes are truncated in renderElement', () => {
    const c = createCore();
    c.reset('root = ' + 'Stack(['.repeat(200) + 'TextContent("a"),TextContent("b"),TextContent("c")' + '])'.repeat(200));
    expect(c.layout(800) && deepErr(c)).toHaveLength(1);
    expect(c.errors()).toHaveLength(1);
    expect(prims(c.layout(800), 'Fallback').length).toBeGreaterThanOrEqual(3);
  });
  it('300 nested Forms hit renderElement depth limit rather than RangeError', () => {
    const c = createCore();
    c.reset('root = ' + 'Form("f", Buttons([]), [FormControl("l", '.repeat(300) + 'Input("i")' + ')])'.repeat(300));
    expect(sceneProblems(c.layout(800))).toEqual([]);
    expect(c.errors()).toEqual([expect.objectContaining({ code: 'max-depth' })]);
  });
  it('thrown exceptions do not leak depth counter state', () => {
    vi.spyOn(registry, 'CardHeader').mockImplementation(() => { throw new Error('x'); });
    const c = createCore();
    c.reset('root = Stack([CardHeader("a")])');
    for (let i = 0; i < 50; i++) { c.layout(300 + i); }
    vi.restoreAllMocks();
    const d = createCore();
    d.reset(stack(198));
    expect(prims(d.layout(800), 'Fallback')).toEqual([]);
    expect(d.errors()).toEqual([]);
  });
  it('throwing component at depth 100 beside a 196-deep chain produces exactly one Fallback', () => {
    vi.spyOn(registry, 'CardHeader').mockImplementation(() => { throw new Error('x'); });
    const c = createCore();
    c.reset(`root = Stack([${'Stack(['.repeat(99)}CardHeader("a")${'])'.repeat(99)}, ${'Stack(['.repeat(196)}TextContent("t")${'])'.repeat(196)}])`);
    expect(prims(c.layout(800), 'Fallback').map((n) => n.props.text)).toEqual(['CardHeader']);
    expect(c.errors().map((e) => e.code)).toEqual(['render-error']);
  });
});

describe('component exceptions (e)', () => {
  afterEach(() => vi.restoreAllMocks());
  const boom = (name: string, msg: string) => vi.spyOn(registry, name).mockImplementation(() => { throw new Error(msg); });
  const P = 'root = Stack([h, TextContent("b")])\nh = CardHeader("a")';

  it('Fallback placed in-line, siblings intact, error reported once after end()', () => {
    boom('CardHeader', 'kaput');
    const c = createCore();
    c.push(P);
    expect(prims(c.layout(800), 'Text').map((n) => n.props.text)).toEqual(['b']);
    expect(c.errors()).toEqual([]);
    c.end();
    const s = c.layout(800);
    expect(prims(s, 'Fallback')).toHaveLength(1);
    expect(prims(s, 'Text')).toHaveLength(1);
    expect(sceneProblems(s)).toEqual([]);
    expect(c.errors()).toEqual([{ code: 'render-error', statementId: 'h', message: 'kaput' }]);
    c.layout(500); c.layout(800); // repeated layouts
    expect(c.errors()).toHaveLength(1);
    c.reset('root = TextContent("ok")');
    c.layout(800);
    expect(c.errors()).toEqual([]);
  });
  it('two throwing components produce two error entries', () => {
    boom('CardHeader', 'one'); boom('TextContent', 'two');
    const c = createCore();
    c.reset(P);
    c.layout(800);
    expect(c.errors().map((e) => e.message).sort()).toEqual(['one', 'two']);
  });
  it('non-Error throws: null-prototype object, null, undefined, string', () => {
    for (const [v, msg] of [[Object.create(null), 'component threw'], [null, 'component threw'], [undefined, 'component threw'], ['str', 'str']] as const) {
      vi.spyOn(registry, 'CardHeader').mockImplementation(() => { throw v; });
      const c = createCore();
      c.reset(P);
      expect(sceneProblems(c.layout(800))).toEqual([]);
      expect(c.errors()).toEqual([{ code: 'render-error', statementId: 'h', message: msg }]);
      vi.restoreAllMocks();
    }
  });
});

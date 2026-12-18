// Deeply nested text on reset/push uses the same bracket depth counter as applyPatch. Beyond depth 1000 the lang-core parser is not invoked:
// parse-exception is reported in errors() (after end), and the scene deterministically renders the longest prefix within the limit.
import { describe, expect, it } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { cut } from './ac4';

const S = (x: string) => `Stack([${x}])`, T = (x: string) => `Tabs([TabItem("t", "v", [${x}])])`;
const nest = (n: number, wrap: (x: string) => string) => { let s = 'TextContent("z")'; for (let i = 0; i < n; i++) s = wrap(s); return `root = ${s}`; };
// brackets: TextContent( = 1, Stack = 2 per level, Tabs = 4, mixed (Tabs+Stack) = 6; limit 1000
const shapes: Record<string, [over: string, under: string]> = {
  Stack: [nest(500, S), nest(499, S)],
  Tabs: [nest(250, T), nest(249, T)],
  mixed: [nest(168, (x) => T(S(x))), nest(165, (x) => T(S(x)))],
};
type C = ReturnType<typeof createCore>;
const crashed = (c: C) => c.errors().filter((e) => e.code === 'parse-exception');
const run = {
  reset: (p: string) => { const c = createCore(); c.reset(p); return c; },
  'push whole': (p: string) => { const c = createCore(); c.push(p); c.end(); return c; },
  'push by 997': (p: string) => { const c = createCore(); for (const ch of cut(p, 997)) c.push(ch); c.end(); return c; },
  'push char-by-char': (p: string) => { const c = createCore(); for (const ch of cut(p, 1)) c.push(ch); c.end(); return c; },
};

describe.each(Object.entries(shapes))('%s', (_n, [over, under]) => {
  for (const [how, go] of Object.entries(run)) {
    it(`${how}: above limit yields parse-exception, below does not; 20 runs`, () => {
      for (let i = 0; i < 20; i++) {
        const c = go(over);
        expect(crashed(c)).toEqual([expect.objectContaining({ message: expect.stringMatching(/^Parser crashed: /) })]);
        expect(crashed(go(under))).toEqual([]);
      }
    }, 60_000); // 20 deep parse runs: can exceed 5s under heavy load
  }
  it('scene on deeply nested text is valid and non-empty (prefix within limit) across reset and push', () => {
    const a = run.reset(over), b = run['push by 997'](over), d = run['push char-by-char'](over);
    const sa = a.layout(400);
    expect(sceneProblems(sa)).toEqual([]);
    expect(sa.nodes.length).toBeGreaterThan(0);
    expect(JSON.stringify(b.layout(400))).toBe(JSON.stringify(sa));
    expect(JSON.stringify(d.layout(400))).toBe(JSON.stringify(sa));
  });
});

describe('behavior', () => {
  const hello = 'root = Stack([TextContent("hello")])\n';
  it('error is hidden until end()', () => {
    const c = createCore();
    c.push(shapes.Stack![0]!);
    expect(c.errors()).toEqual([]);
    c.end();
    expect(crashed(c)).toHaveLength(1);
  });
  it('pushing a deeply nested tail keeps existing scene nodes; subsequent shallow reset clears error', () => {
    const c = createCore();
    c.push(hello + 'x = ' + 'Stack(['.repeat(600));
    const before = JSON.stringify(c.layout(400));
    c.push('TextContent("a")' + '])'.repeat(600));
    c.end();
    expect(crashed(c)).toHaveLength(1);
    expect(c.layout(400).nodes.some((n) => n.props.text === 'hello')).toBe(true);
    expect(before).toContain('hello');
    c.reset(hello);
    expect(crashed(c)).toEqual([]);
  });
  it('deeper than 200 levels but within bracket limit: Core reports max-depth without parse-exception', () => {
    const c = run.reset(shapes.Stack![1]!);
    c.layout(400);
    expect(c.errors().map((e) => e.code)).toEqual(['max-depth']);
  });
  const N = 'x = ' + 'Stack(['.repeat(600) + 'TextContent("a")' + '])'.repeat(600);
  const forms: Record<string, string> = {
    'fence inside multiline string without outer fence': `root = Stack([TextContent("a\n\`\`\`\njson\n")])\n${N}`,
    'empty fence + program after': '```\n```\n' + N,
    'fenced data block + program outside': 'Data:\n```json\n{"k": 1}\n```\n' + N,
    'closing brackets inside json fence do not reset outer depth': 'x = ' + 'Stack(['.repeat(300) + '\n```json\n' + '])'.repeat(300) + '\n```\ny = ' + 'Stack(['.repeat(300) + 'TextContent("a")' + '])'.repeat(300) + '\nroot = TextContent("r")\n',
    'fenced program': '```openui\n' + N + '\n```',
  };
  for (const [name, p] of Object.entries(forms)) it(`tooDeep bypass check: ${name}`, () => {
    for (const go of Object.values(run).slice(0, 3)) expect(crashed(go(p))).toHaveLength(1);
    const c = createCore();
    c.applyPatch(p, true); c.end();
    expect(crashed(c)).toHaveLength(1);
  });
  it('Stack x 1999: parser skipped, scene stays non-empty on reset and any push', () => {
    const p = nest(1999, S);
    for (let i = 0; i < 5; i++) for (const go of Object.values(run)) expect(go(p).layout(400).nodes.length).toBeGreaterThan(0);
  });
  it('scene renders only the prefix: tail after deep nesting is not rendered', () => {
    const p = `root = Stack([TextContent("head"), ${nest(501, S).slice(7)}, TextContent("tail")])`;
    for (const go of Object.values(run)) { const t = go(p).layout(400).nodes.map((n) => n.props.text); expect(t).toContain('head'); expect(t).not.toContain('tail'); }
  });
  it('plain prose with brackets outside fences produces no error', () => {
    const prose = 'Here is the result (see below) [1] {a}. ' + ')))]]]}}} (( unclosed\n';
    for (const p of [prose + '```\n' + hello + '```\n', prose.repeat(300) + hello, hello + '# ' + '('.repeat(5000) + '\nx = TextContent("' + '('.repeat(5000) + '")']) {
      for (const go of Object.values(run).slice(0, 3)) expect(crashed(go(p))).toEqual([]);
    }
  });
});

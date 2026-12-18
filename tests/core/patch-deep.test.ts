// applyPatch on patches that would overflow the stack in mergeStatements/split: host stays alive, error in errors(), scene unchanged.
import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';

const BASE = 'root = Stack([a, b])\na = TextContent("one")\nb = TextContent("two")\n';
const S = (x: string) => `Stack([${x}])`, T = (x: string) => `Tabs([TabItem("t", "v", [${x}])])`;
const nest = (n: number, wrap: (x: string, i: number) => string) => { let s = 'TextContent("z")'; for (let i = 0; i < n; i++) s = wrap(s, i); return `root = ${s}\n`; };
const deep: Record<string, string> = {
  'Stack×1999': nest(1999, S),
  'Tabs×1000': nest(1000, T),
  'mixed×1000': nest(1000, (x) => T(S(x))),
};
// brackets: TextContent( = 1, Stack = 2 per level, Tabs = 4 per level; limit 1000 (neither mergeStatements nor parser overflows at that depth)
const over = { Stack: nest(500, S), Tabs: nest(250, T) }; // 1001 brackets
const crashed = (c: ReturnType<typeof createCore>) => c.errors().find((e) => e.code === 'parse-exception');
const cut = (s: string, n: number) => Array.from({ length: Math.ceil(s.length / n) }, (_, i) => s.slice(i * n, (i + 1) * n));
const make = () => { const c = createCore(); c.reset(BASE); c.end(); return c; };
const feed = (c: ReturnType<typeof createCore>, parts: readonly string[]) => parts.forEach((p, i) => c.applyPatch(p, i === parts.length - 1));

describe.each(Object.entries(deep))('deep patch %s', (_n, patch) => {
  for (const [how, parts] of [['whole', [patch]], ['chunks of 997', cut(patch, 997)]] as const) {
    it(how, () => {
      const c = make();
      const before = JSON.stringify(c.layout(400).nodes);
      expect(() => feed(c, parts)).not.toThrow();
      expect(c.errors().some((e) => e.code === 'parse-exception')).toBe(true);
      expect(JSON.stringify(c.layout(400).nodes)).toBe(before);
      // subsequent normal patch still applies
      expect(() => c.applyPatch('b = TextContent("three")', true)).not.toThrow();
      const after = JSON.stringify(c.layout(400).nodes);
      expect(after).not.toBe(before);
      expect(after).toContain('three');
      expect(c.errors().some((e) => e.code === 'parse-exception')).toBe(false);
    });
  }
});

describe('1000-bracket limit boundary', () => {
  const rejected = (patch: string) => {
    const c = make();
    const before = JSON.stringify(c.layout(400).nodes);
    expect(() => c.applyPatch(patch, true)).not.toThrow();
    expect(crashed(c)?.message).toBe('Parser crashed: patch nested deeper than 1000 brackets');
    expect(JSON.stringify(c.layout(400).nodes)).toBe(before);
  };
  it.each(Object.entries(over))('%s at 1001 brackets is rejected', (_n, p) => rejected(p));
  it.each([['Stack', nest(499, S)], ['Tabs', nest(249, T)]])('%s at 999/997 brackets applies', (_n, p) => {
    const c = make();
    c.applyPatch(p, true);
    expect(crashed(c)).toBeUndefined();
    expect(c.errors().some((e) => e.code === 'max-depth')).toBe(true);
  });
  it('brackets inside string literals are not counted', () => {
    const c = make();
    c.applyPatch('a = TextContent("' + '('.repeat(1100) + '")', true);
    expect(crashed(c)).toBeUndefined();
    expect(JSON.stringify(c.layout(400).nodes)).toContain('(((');
  });
  it('brackets inside comments are not counted', () => {
    const c = make();
    c.applyPatch('// ' + '('.repeat(1100) + '\nb = TextContent("three")', true);
    expect(crashed(c)).toBeUndefined();
    expect(JSON.stringify(c.layout(400).nodes)).toContain('three');
  });
  it('apostrophe in prose before fence does not enter string mode', () => rejected("Here's it:\n```openui\n" + over.Stack + "```\n"));
  it('extra `)` before program does not make depth counter negative', () => rejected(')'.repeat(600) + '\n' + over.Stack));
  it('escaped quote inside string does not toggle string mode', () => rejected('a = TextContent("5\\" tile")\n' + over.Stack));
  it('# line with apostrophe is treated as a comment', () => rejected("# don't\n" + over.Stack));
  it('multiple fences: all fenced blocks are counted', () => rejected('```openui\na = TextContent("A2")\n```\nAnd:\n```openui\n' + over.Stack + '```\n'));
});

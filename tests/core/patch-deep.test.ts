// applyPatch на патче, на котором mergeStatements/split падают по стеку (AC-6): хост не падает, ошибка в errors(), сцена прежняя.
import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';

const BASE = 'root = Stack([a, b])\na = TextContent("один")\nb = TextContent("два")\n';
const S = (x: string) => `Stack([${x}])`, T = (x: string) => `Tabs([TabItem("t", "v", [${x}])])`;
const nest = (n: number, wrap: (x: string, i: number) => string) => { let s = 'TextContent("z")'; for (let i = 0; i < n; i++) s = wrap(s, i); return `root = ${s}\n`; };
const deep: Record<string, string> = {
  'Stack×1999': nest(1999, S),
  'Tabs×1000': nest(1000, T),
  'смешанный×1000': nest(1000, (x) => T(S(x))),
};
// скобок: TextContent( = 1, Stack = 2 на уровень, Tabs = 4 на уровень; лимит 1000 (ни mergeStatements, ни парсер на такой глубине ещё не падают)
const over = { Stack: nest(500, S), Tabs: nest(250, T) }; // 1001 скобка
const crashed = (c: ReturnType<typeof createCore>) => c.errors().find((e) => e.code === 'parse-exception');
const cut = (s: string, n: number) => Array.from({ length: Math.ceil(s.length / n) }, (_, i) => s.slice(i * n, (i + 1) * n));
const make = () => { const c = createCore(); c.reset(BASE); c.end(); return c; };
const feed = (c: ReturnType<typeof createCore>, parts: readonly string[]) => parts.forEach((p, i) => c.applyPatch(p, i === parts.length - 1));

describe.each(Object.entries(deep))('глубокий патч %s', (_n, patch) => {
  for (const [how, parts] of [['целиком', [patch]], ['чанками по 997', cut(patch, 997)]] as const) {
    it(how, () => {
      const c = make();
      const before = JSON.stringify(c.layout(400).nodes);
      expect(() => feed(c, parts)).not.toThrow();
      expect(c.errors().some((e) => e.code === 'parse-exception')).toBe(true);
      expect(JSON.stringify(c.layout(400).nodes)).toBe(before);
      // следующий нормальный патч применяется
      expect(() => c.applyPatch('b = TextContent("три")', true)).not.toThrow();
      const after = JSON.stringify(c.layout(400).nodes);
      expect(after).not.toBe(before);
      expect(after).toContain('три');
      expect(c.errors().some((e) => e.code === 'parse-exception')).toBe(false);
    });
  }
});

describe('граница лимита 1000 скобок', () => {
  const rejected = (patch: string) => {
    const c = make();
    const before = JSON.stringify(c.layout(400).nodes);
    expect(() => c.applyPatch(patch, true)).not.toThrow();
    expect(crashed(c)?.message).toBe('Parser crashed: patch nested deeper than 1000 brackets');
    expect(JSON.stringify(c.layout(400).nodes)).toBe(before);
  };
  it.each(Object.entries(over))('%s на 1001 скобку отвергается', (_n, p) => rejected(p));
  it.each([['Stack', nest(499, S)], ['Tabs', nest(249, T)]])('%s на 999/997 скобок применяется', (_n, p) => {
    const c = make();
    c.applyPatch(p, true);
    expect(crashed(c)).toBeUndefined();
    expect(c.errors().some((e) => e.code === 'max-depth')).toBe(true);
  });
  it('скобка в строке не считается', () => {
    const c = make();
    c.applyPatch('a = TextContent("' + '('.repeat(1100) + '")', true);
    expect(crashed(c)).toBeUndefined();
    expect(JSON.stringify(c.layout(400).nodes)).toContain('(((');
  });
  it('скобки в комментарии не считаются', () => {
    const c = make();
    c.applyPatch('// ' + '('.repeat(1100) + '\nb = TextContent("три")', true);
    expect(crashed(c)).toBeUndefined();
    expect(JSON.stringify(c.layout(400).nodes)).toContain('три');
  });
  it('апостроф в прозе перед оградой не включает строковый режим', () => rejected("Here's it:\n```openui\n" + over.Stack + "```\n"));
  it('лишние `)` перед программой не уводят счётчик в минус', () => rejected(')'.repeat(600) + '\n' + over.Stack));
  it('нечётная \\" в строке не переворачивает строковый режим', () => rejected('a = TextContent("5\\" tile")\n' + over.Stack));
  it('# с апострофом — комментарий', () => rejected("# don't\n" + over.Stack));
  it('две ограды: считаются все блоки', () => rejected('```openui\na = TextContent("A2")\n```\nAnd:\n```openui\n' + over.Stack + '```\n'));
});

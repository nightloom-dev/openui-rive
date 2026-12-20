// reset/push очень глубокого текста (0et.68): тот же счётчик скобок, что у applyPatch (0et.30). Глубже 1000 парсер lang-core не вызывается:
// parse-exception в errors() (после end), сцена — по самому длинному префиксу в пределах лимита, детерминированно.
import { describe, expect, it } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { cut } from './ac4';

const S = (x: string) => `Stack([${x}])`, T = (x: string) => `Tabs([TabItem("t", "v", [${x}])])`;
const nest = (n: number, wrap: (x: string) => string) => { let s = 'TextContent("z")'; for (let i = 0; i < n; i++) s = wrap(s); return `root = ${s}`; };
// скобок: TextContent( = 1, Stack = 2 на уровень, Tabs = 4, смешанный (Tabs+Stack) = 6; лимит 1000
const shapes: Record<string, [over: string, under: string]> = {
  Stack: [nest(500, S), nest(499, S)],
  Tabs: [nest(250, T), nest(249, T)],
  смешанный: [nest(168, (x) => T(S(x))), nest(165, (x) => T(S(x)))],
};
type C = ReturnType<typeof createCore>;
const crashed = (c: C) => c.errors().filter((e) => e.code === 'parse-exception');
const run = {
  reset: (p: string) => { const c = createCore(); c.reset(p); return c; },
  'push целиком': (p: string) => { const c = createCore(); c.push(p); c.end(); return c; },
  'push по 997': (p: string) => { const c = createCore(); for (const ch of cut(p, 997)) c.push(ch); c.end(); return c; },
  'push посимвольно': (p: string) => { const c = createCore(); for (const ch of cut(p, 1)) c.push(ch); c.end(); return c; },
};

describe.each(Object.entries(shapes))('%s', (_n, [over, under]) => {
  for (const [how, go] of Object.entries(run)) {
    it(`${how}: выше лимита — parse-exception, ниже — нет; 20 повторов`, () => {
      for (let i = 0; i < 20; i++) {
        const c = go(over);
        expect(crashed(c)).toEqual([expect.objectContaining({ message: expect.stringMatching(/^Parser crashed: /) })]);
        expect(crashed(go(under))).toEqual([]);
      }
    }, 60_000); // 20 повторов глубокого парса: под нагрузкой CI/ноута >5 с
  }
  it('сцена на глубоком тексте — валидная и непустая (префикс в пределах лимита), как при reset и при push', () => {
    const a = run.reset(over), b = run['push по 997'](over), d = run['push посимвольно'](over);
    const sa = a.layout(400);
    expect(sceneProblems(sa)).toEqual([]);
    expect(sa.nodes.length).toBeGreaterThan(0);
    expect(JSON.stringify(b.layout(400))).toBe(JSON.stringify(sa));
    expect(JSON.stringify(d.layout(400))).toBe(JSON.stringify(sa));
  });
});

describe('поведение', () => {
  const hello = 'root = Stack([TextContent("hello")])\n';
  it('ошибка скрыта до end()', () => {
    const c = createCore();
    c.push(shapes.Stack![0]!);
    expect(c.errors()).toEqual([]);
    c.end();
    expect(crashed(c)).toHaveLength(1);
  });
  it('push глубокого хвоста: сцена прежняя (узлы не пропадают), следующий reset неглубокого текста сбрасывает ошибку', () => {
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
  it('глубже 200 уровней, но в пределах лимита: max-depth от Core, parse-exception нет', () => {
    const c = run.reset(shapes.Stack![1]!);
    c.layout(400);
    expect(c.errors().map((e) => e.code)).toEqual(['max-depth']);
  });
  const N = 'x = ' + 'Stack(['.repeat(600) + 'TextContent("a")' + '])'.repeat(600);
  const forms: Record<string, string> = {
    'ограда внутри многострочной строки без внешней ограды': `root = Stack([TextContent("a\n\`\`\`\njson\n")])\n${N}`,
    'пустая ограда + программа после': '```\n```\n' + N,
    'блок данных в ограде + программа снаружи': 'Data:\n```json\n{"k": 1}\n```\n' + N,
    'закрывающие внутри json не обнуляют счёт снаружи': 'x = ' + 'Stack(['.repeat(300) + '\n```json\n' + '])'.repeat(300) + '\n```\ny = ' + 'Stack(['.repeat(300) + 'TextContent("a")' + '])'.repeat(300) + '\nroot = TextContent("r")\n',
    'программа в ограде': '```openui\n' + N + '\n```',
  };
  for (const [name, p] of Object.entries(forms)) it(`обход tooDeep: ${name}`, () => {
    for (const go of Object.values(run).slice(0, 3)) expect(crashed(go(p))).toHaveLength(1);
    const c = createCore();
    c.applyPatch(p, true); c.end();
    expect(crashed(c)).toHaveLength(1);
  });
  it('Stack×1999: парсер не вызывается — сцена непустая при reset и любом push', () => {
    const p = nest(1999, S);
    for (let i = 0; i < 5; i++) for (const go of Object.values(run)) expect(go(p).layout(400).nodes.length).toBeGreaterThan(0);
  });
  it('сцена — префикс, а не весь текст: хвост после глубокой части не рисуется', () => {
    const p = `root = Stack([TextContent("head"), ${nest(501, S).slice(7)}, TextContent("tail")])`;
    for (const go of Object.values(run)) { const t = go(p).layout(400).nodes.map((n) => n.props.text); expect(t).toContain('head'); expect(t).not.toContain('tail'); }
  });
  it('обычная проза со скобками вне ограды — без ошибки', () => {
    const prose = 'Вот результат (см. ниже) [1] {a}. ' + ')))]]]}}} (( не закрыто\n';
    for (const p of [prose + '```\n' + hello + '```\n', prose.repeat(300) + hello, hello + '# ' + '('.repeat(5000) + '\nx = TextContent("' + '('.repeat(5000) + '")']) {
      for (const go of Object.values(run).slice(0, 3)) expect(crashed(go(p))).toEqual([]);
    }
  });
});

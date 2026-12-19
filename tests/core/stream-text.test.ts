import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { streamText } from '../../src/modules/core/runtime/runtime';
import { createCore } from '../../src/index';

// Эталон: прежняя (квадратичная на длинных сериях слэшей) регулярка среза оборванного escape.
const oldCut = (text: string) => {
  const m = /(\\+)(u[0-9a-fA-F]{0,3})?$/.exec(text);
  return m && m[1]!.length % 2 ? text.slice(0, m.index + m[1]!.length - 1) : text;
};
// Строки без переопределений: streamText = срез escape + срез хвостового оператора, оператора в алфавите нет.
const lone = (s: string) => `"${s}`;

describe('egl.9: срез оборванного escape', () => {
  it('законченный escape `é` не срезается, оборванный срезается', () => {
    expect(streamText('x = "café')).toBe('x = "café');
    expect(streamText('x = "caf\\u00e')).toBe('x = "caf');
    expect(streamText('x = "caf\\u00e9')).toBe('x = "caf\\u00e9'); // четыре hex — законченный escape
    expect(streamText('x = "caf\\u00e9\\')).toBe('x = "caf\\u00e9');
  });
  it('то же через стрим ядра: строка доходит целиком', () => {
    const t = (p: string) => { const c = createCore(); c.push(p); return c.layout(400).nodes.map((n) => n.props.text).filter((x) => typeof x === 'string'); };
    expect(t('root = TextContent("café')).toEqual(['café']);
    expect(t('root = TextContent("caf\\u00e')).toEqual(['caf']);
    expect(t('root = TextContent("caf\\u00e9')).toEqual(['café']);
  });
  const ALPHA = ['\\', 'u', '0', '1', 'a', 'F', '"', 'x', 'z', ' '];
  it('property: новая функция == старая регулярка (случайные строки и все строки длины <= 6)', () => {
    let seed = 12345;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let i = 0; i < 2000; i++) {
      const s = Array.from({ length: rnd(14) }, () => ALPHA[rnd(ALPHA.length)]!).join('');
      expect(streamText(lone(s)), JSON.stringify(s)).toBe(oldCut(lone(s)));
    }
    const small = ['\\', 'u', '0', 'a', '"', 'x'];
    const all = (n: number): string[] => (n === 0 ? [''] : all(n - 1).flatMap((p) => small.map((c) => p + c)));
    for (let n = 0; n <= 6; n++) for (const s of all(n)) expect(streamText(lone(s)), JSON.stringify(s)).toBe(oldCut(lone(s)));
  });
  const fast = (s: string, ms = 50) => { const t0 = performance.now(); const r = streamText(s); expect(performance.now() - t0).toBeLessThan(ms); return r; };
  it('линейность: 20000 слэшей + x и 20000 пустых строк', () => {
    const s = '"' + '\\'.repeat(20000) + 'x';
    expect(fast(s)).toBe(s);
    expect(fast('y = 0\n' + '\n'.repeat(20000) + 'z = 1\nx = 1\nx = 2')).toContain('x = 1');
  });
  it('первое определение после пустой строки не скрывается', () => {
    const p = 'root = Stack([a])\n\na = TextContent("hel';
    expect(streamText(p)).toBe(p);
    for (let i = p.indexOf('a ='); i <= p.length; i++) if (!/=\s*$/.test(p.slice(0, i))) expect(streamText(p.slice(0, i))).toBe(p.slice(0, i));
    let held = 0;
    for (const f of ['gallery', 't1']) {
      const g = fs.readFileSync(path.resolve(import.meta.dirname, `../../spec/${f}.oui`), 'utf8');
      for (let i = 1; i <= g.length; i += 7) { const t = g.slice(0, i); if (streamText(t).length < t.length && !/[\\\-+*/%?&|.<>=!:][ \t]*$/.test(t)) held++; }
    }
    expect(held).toBe(0);
  });
  it('`x == 1` не считается определением', () => {
    expect(streamText('x = 1\nx == 2')).toBe('x = 1\nx == 2');
    expect(streamText('x == 1\nx = 2')).toBe('x == 1\nx = 2');
  });
  it('кавычки: `?` в строке не открывает тернарник', () => {
    expect(streamText('$q = "a"\n$q = "Why?"\n')).toBe('$q = "a"\n$q = "Why?"\n');
  });
});

describe('egl.9: регулярка оператора линейна', () => {
  it('длинные хвосты пробелов и операторов', () => {
    for (const s of ['x = a' + ' '.repeat(200000), 'x = a' + '+'.repeat(200000), 'x = a' + ' '.repeat(200000) + 'x', 'x = a' + ' +'.repeat(60000) + 'x']) streamText(s);
  }, 5000);
});

describe('egl.32: чётность кавычек', () => {
  it('апостроф в комментарии `#` и `//` не открывает строку', () => {
    expect(streamText('# it\'s\nx = Text("a") +')).toBe('# it\'s\nx = Text("a") ');
    expect(streamText('// don\'t\nx = Text("a") +')).toBe('// don\'t\nx = Text("a") ');
  });
  it('оператор внутри строки в одинарных кавычках или после `\\"` не срезается; вне строки срезается', () => {
    for (const x of [`x = Text('a +`, `x = Text("a \\" +`, `x = Text('it"s +`]) expect(streamText(x), x).toBe(x);
    expect(streamText(`x = Text('a') +`)).toBe(`x = Text('a') `);
    expect(streamText(`x = Text("a \\"b") +`)).toBe(`x = Text("a \\"b") `);
  });
});

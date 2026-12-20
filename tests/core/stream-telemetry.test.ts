// Телеметрия стрима в Core: Scene.stream.phase и justPatched/patchedKeys (b49.16).
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { sceneProblems, type Core, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { cut } from './ac4';

const BASE = `root = Stack([title, a, ab, card])
title = TextContent("Title")
a = TextContent("A")
ab = TextContent("AB")
card = Card([TextContent("inl"), kid])
kid = TextContent("kid")
`;
const make = (text = BASE) => { const c = createCore(); c.reset(text); return c; };
const lay = (c: Core) => { const s = c.layout(400); expect(sceneProblems(s)).toEqual([]); return s; };
const flagged = (s: Scene) => s.nodes.filter((n) => n.justPatched).map((n) => n.key);
const patch = (c: Core, p: string) => { c.applyPatch(p, true); return lay(c); };

test('фазы: idle -> streaming -> settled, reset, error', () => {
  const c = createCore();
  expect(lay(c).stream).toEqual({ phase: 'idle' });
  c.push('root = Stack([a])\n');
  expect(lay(c).stream?.phase).toBe('streaming');
  c.push('a = TextContent("A")\n');
  c.end();
  expect(lay(c).stream).toEqual({ phase: 'settled' });
  c.reset('');
  expect(lay(c).stream?.phase).toBe('idle');
  c.reset(BASE);
  expect(lay(c).stream?.phase).toBe('settled');
  const bad = createCore();
  bad.push('root = Stack([Nope(');
  expect(lay(bad).stream?.phase).toBe('streaming'); // пока идёт стрим, ошибки не в счёт
  bad.end();
  expect(bad.errors().length).toBeGreaterThan(0);
  expect(lay(bad).stream?.phase).toBe('error');
  const bad2 = createCore();
  bad2.reset('root = Stack([Nope(');
  expect(lay(bad2).stream?.phase).toBe('error');
});

test('фазы патча: streaming до done, потом settled; ошибка патча — error', () => {
  const c = make();
  c.applyPatch('a = TextCont', false);
  expect(lay(c).stream?.phase).toBe('streaming');
  c.applyPatch('ent("A2")', false);
  expect(lay(c).stream?.phase).toBe('streaming');
  c.applyPatch('\n', true);
  expect(lay(c).stream?.phase).toBe('settled');
  const d = make();
  d.applyPatch('a = Nope(', true);
  expect(d.errors().length).toBeGreaterThan(0);
  expect(lay(d).stream?.phase).toBe('error');
});

test('патч одного statement: помечены только его узлы, не соседние, не ab, не ребёнок по ссылке', () => {
  const c = make();
  const before = lay(c);
  expect(flagged(before)).toEqual([]);
  expect(before.nodes.every((n) => !('justPatched' in n))).toBe(true);
  expect(before.stream).toEqual({ phase: 'settled' });
  const s = patch(c, 'a = TextContent("A2")');
  expect(flagged(s)).toEqual(['a/0']);
  expect(s.stream).toEqual({ phase: 'settled', patchedKeys: ['a/0'] });
  expect(s.nodes.map((n) => n.key)).toContain('ab/0');
  const s2 = patch(c, 'card = Card([TextContent("inl2"), kid])');
  const cardKeys = s2.nodes.map((n) => n.key).filter((k) => /^card(\/|\.|#|$)/.test(k));
  expect(cardKeys.length).toBeGreaterThan(1);
  expect(flagged(s2)).toEqual(cardKeys); // inline-ребёнок card помечен, kid (свой statement) — нет
  expect(s2.stream?.patchedKeys).toEqual(cardKeys);
  expect(flagged(s2)).not.toContain('kid/0');
  expect(s2.nodes.find((n) => n.key === 'a/0')).not.toHaveProperty('justPatched'); // набор прежнего патча снят
});

test('патч, добавляющий statement и меняющий root; повтор слово в слово не метит', () => {
  const c = make();
  const s = patch(c, 'root = Stack([title, a, ab, card, extra])\nextra = TextContent("X")');
  const roots = s.nodes.filter((n) => /^root(\/|\.|#|$)/.test(n.key)).map((n) => n.key);
  expect(flagged(s)).toEqual(s.nodes.map((n) => n.key).filter((k) => roots.includes(k) || k.startsWith('extra')));
  expect(flagged(s)).toContain('extra/0');
  expect(flagged(s)).not.toContain('a/0');
  const d = make();
  const same = patch(d, 'a = TextContent("A")\nab = TextContent("AB")');
  expect(flagged(same)).toEqual([]);
  expect(same.stream).toEqual({ phase: 'settled' });
});

test('чанки по 1 символу: набор только растёт и в конце равен набору патча одним куском', () => {
  const p = 'title = TextContent("T2")\nab = TextContent("AB2")\n';
  const whole = patch(make(), p);
  const c = make();
  let prev: string[] = [];
  for (const ch of cut(p, 1)) {
    c.applyPatch(ch, false);
    const f = flagged(lay(c));
    for (const k of prev) expect(f).toContain(k);
    prev = f;
  }
  c.applyPatch('', true);
  const end = lay(c);
  expect(flagged(end)).toEqual(['title/0', 'ab/0']);
  expect(flagged(end)).toEqual(flagged(whole));
  expect(end.stream).toEqual(whole.stream);
});

test('ввод, смена кита и смена ширины флаги не снимают; следующий патч, feed и reset снимают', () => {
  const c = make('root = Stack([f, a])\nf = Input("n", "Name", "text")\na = TextContent("A")\n');
  const s = patch(c, 'a = TextContent("A2")');
  const input = s.nodes.find((n) => n.primitive === 'Input')!;
  expect(flagged(s)).toEqual(['a/0']);
  c.dispatch({ type: 'input', key: input.key, value: 'xy', caret: 2 });
  expect(flagged(lay(c))).toEqual(['a/0']);
  c.setKit(stubKit());
  expect(flagged(c.layout(300))).toEqual(['a/0']);
  const s2 = patch(c, 'f = Input("n", "Name2", "text")');
  expect(flagged(s2)).toEqual([input.key]);
  c.push('\n');
  expect(flagged(lay(c))).toEqual([]);
  patch(c, 'a = TextContent("A3")');
  c.reset(BASE);
  expect(flagged(lay(c))).toEqual([]);
  expect(lay(c).stream).toEqual({ phase: 'settled' });
});

test('реплей q4-revenue-weekly поверх q4-revenue: помечены узлы графика, но не все', () => {
  const read = (f: string) => readFileSync(`playground/streams/${f}.jsonl`, 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk);
  const c = createCore();
  c.reset(read('q4-revenue').join(''));
  lay(c);
  const chunks = read('q4-revenue-weekly');
  chunks.slice(0, -1).forEach((ch) => c.applyPatch(ch, false));
  c.applyPatch(chunks.at(-1)!, true);
  const s = lay(c);
  expect(c.errors()).toEqual([]);
  const f = s.nodes.filter((n) => n.justPatched);
  expect(f.length).toBeGreaterThan(0);
  expect(f.length).toBeLessThan(s.nodes.length);
  expect(f.some((n) => n.key.startsWith('revenueChart'))).toBe(true);
  expect(s.nodes.filter((n) => n.key.startsWith('revenueChart')).every((n) => n.justPatched)).toBe(true);
  expect(s.stream?.patchedKeys).toEqual(f.map((n) => n.key));
});

test('упавший Query после end() оставляет settled (ошибка инструмента — не ошибка стрима)', async () => {
  const c = createCore({ ghosts: false, tools: { boom: async () => { throw new Error('net'); } } });
  c.push('$r = Query("boom", {}, {})\nroot = Stack([TextContent("x")])\n');
  c.end();
  expect(lay(c).stream).toEqual({ phase: 'settled' });
  await new Promise((r) => setTimeout(r, 20));
  const s = lay(c);
  expect(c.errors().length).toBeGreaterThan(0);
  expect(s.stream?.phase).toBe('settled');
});

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sceneProblems, type LibrarySpec, type Scene } from '../../src/contracts/index';
import { createCore as fromIndex } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import type { ComponentFn, Ctx, El } from '../../src/modules/core/types';
import { createCore } from '../../src/modules/core/index';

const T1 = [
  '$sel = "a"',
  'root = Stack([head, TextContent($sel), md, btns, note, Chart([1, 2])])',
  'head = Card([CardHeader("Заказ", "тест"), TextContent("Строка с «кавычками» и \\"экранированием\\"")])',
  'md = MarkDownRenderer("# Заголовок **жирный** и текст")',
  'note = Separator()',
  'btns = Buttons([save, pick])',
  'save = Button("Save", @ToAssistant("Save order"))',
  'pick = Button("Pick B", @Set($sel, "b"))',
  '',
].join('\n');

const FORM = [
  '$q = "init"',
  'root = Stack([Input("q", "bound", "text", null, $q), Form("f", Buttons([Button("Send", @ToAssistant("send"))]), [FormControl("E", Input("email", "inform", "text"))]), Input("email", "loose", "text"), Input("other", "o2", "text")])',
  '',
].join('\n');

const cut = (s: string, sizes: number[]) => {
  const out: string[] = [];
  for (let i = 0, k = 0; i < s.length; k++) { const n = sizes[k % sizes.length]!; out.push(s.slice(i, i + n)); i += n; }
  return out;
};
const byLabel = (s: Scene, label: string) => s.nodes.find((n) => n.label === label)!;
const input = (c: ReturnType<typeof createCore>, label: string) => byLabel(c.layout(400), label);
const done = (program = T1) => { const c = createCore(); c.reset(program); return c; };
const click = (c: ReturnType<typeof createCore>, label: string) => c.dispatch({ type: 'click', key: byLabel(c.layout(400), label).key });
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const fixtureLib = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../conformance/fixtures/1.0/library.json'), 'utf8')) as LibrarySpec;

// Slider в registry пока нет: тестовый компонент, чтобы проверить маршрут change -> on.change
vi.mock('../../src/modules/core/components/index', async (orig) => {
  const m = await orig<typeof import('../../src/modules/core/components/index')>();
  const Slider: ComponentFn = (el, ctx) => {
    const f = ctx.field(el, String(el.props.name));
    return { id: '', primitive: 'Slider', role: 'slider', props: { value: String(f.value) }, on: { change: (v) => f.set(v) } };
  };
  // Separator исключён намеренно: тест Fallback («компонент есть в спеке, но не в реестре») не должен зависеть от того, какие компоненты уже реализованы
  const registry = Object.fromEntries(Object.entries(m.registry).filter(([k]) => k !== 'Separator'));
  return { ...m, renderElement: (el: El, ctx: Ctx) => m.renderElement(el, ctx, { ...registry, Slider }) };
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('createCore', () => {
  it('экспортируется из index модуля и пакета', () => {
    expect(fromIndex).toBe(createCore);
  });

  it('T1 по чанкам: сцены валидны, ключи стабильны, финал = reset(всё)', () => {
    // 1 и 7 режут и посреди строки, и посреди строкового литерала
    for (const sizes of [[1], [7], [3, 11, 2], [40]]) {
      const c = createCore({ ghosts: false }); // Ghost → узел с тем же префиксом проверяет ghosts.test.ts
      const seen = new Map<string, string>();
      for (const chunk of cut(T1, sizes)) {
        c.push(chunk);
        const scene = c.layout(400);
        expect(sceneProblems(scene)).toEqual([]);
        for (const [k, p] of seen) expect(scene.nodes.find((n) => n.key === k)?.primitive, `${k} пропал/сменился`).toBe(p);
        for (const n of scene.nodes) if (!seen.has(n.key)) seen.set(n.key, n.primitive);
      }
      c.end();
      expect(c.layout(400)).toEqual(done().layout(400));
    }
  });

  it('errors(): до end() пусто, после — unknown-component, копия; reset чистит; мусор и обрыв не бросают', () => {
    const c = createCore();
    c.push(T1);
    c.layout(400);
    expect(c.errors()).toEqual([]);
    c.end();
    expect(c.errors().map((e) => e.code)).toContain('unknown-component');
    expect(c.errors()).not.toBe(c.errors());
    expect(c.layout(400).nodes.some((n) => n.primitive === 'Fallback')).toBe(true);
    c.reset('root = Stack([TextContent("ok")])\n');
    expect(c.errors()).toEqual([]);
    for (const junk of ['}{ ))) ===', 'root = Stack([Text("обрыв', '\u0000\uD800 root =', '']) {
      const j = createCore();
      j.push(junk);
      expect(() => j.layout(300)).not.toThrow();
      j.end();
      expect(sceneProblems(j.layout(300))).toEqual([]);
      expect(() => j.errors()).not.toThrow();
    }
  });

  it('клик: @Set меняет state() и сцену; ToAssistant, OpenUrl, кастомное и действие без пропса идут в onHostAction', () => {
    const c = createCore({ library: fixtureLib });
    c.reset('root = Stack([copy, Button("One")])\ncopy = Button("Copy", @CopyToClipboard("hello"))\n');
    const custom = vi.fn();
    c.onHostAction(custom);
    click(c, 'Copy');
    click(c, 'One'); // действия нет — ничего не шлём
    expect(custom.mock.calls).toEqual([[{ action: 'CopyToClipboard', args: [{ text: 'hello' }], event: expect.objectContaining({ type: 'CopyToClipboard', params: { text: 'hello' }, humanFriendlyMessage: '' }) }]]);

    const d = createCore();
    d.reset(T1 + 'docs = Button("Docs", @OpenUrl("https://example.com"))\nmore = Stack([docs, Button("Plain")])\n');
    d.push('');
    const host = vi.fn();
    d.onHostAction(host);
    const before = d.layout(400);
    const wake = vi.fn();
    d.onChange(wake);
    d.dispatch({ type: 'click', key: byLabel(before, 'Pick B').key });
    expect(d.state().$sel).toBe('b');
    expect(wake).toHaveBeenCalled();
    const after = d.layout(400);
    expect(after).not.toBe(before);
    expect(JSON.stringify(after)).not.toEqual(JSON.stringify(before));
    click(d, 'Save');
    expect(host.mock.calls).toEqual([[{ action: 'ToAssistant', args: ['Save order', undefined], event: expect.objectContaining({ type: 'continue_conversation', humanFriendlyMessage: 'Save order' }) }]]);
    const o = createCore();
    o.reset('root = Stack([Button("Docs", @OpenUrl("https://example.com"))])\n');
    o.onHostAction(host);
    click(o, 'Docs');
    expect(host).toHaveBeenLastCalledWith({ action: 'OpenUrl', args: ['https://example.com'], event: expect.objectContaining({ type: 'open_url', params: { url: 'https://example.com' }, humanFriendlyMessage: '' }) });
  });

  it('setKit меняет rect; layout без изменений отдаёт тот же объект; onChange синхронный', () => {
    const c = done();
    const a = c.layout(400);
    expect(c.layout(400)).toBe(a);
    expect(c.layout(300)).not.toBe(a);
    const wake = vi.fn(() => void c.layout(400)); // подписчик сразу перерисовывает
    c.onChange(wake);
    c.setKit(stubKit({ space: 12, textScale: 1.5 }));
    expect(wake).toHaveBeenCalledTimes(1);
    const b = c.layout(400);
    expect(b.nodes.map((n) => n.rect)).not.toEqual(a.nodes.map((n) => n.rect));
    expect(c.layout(400)).toBe(b);
    c.push(' ');
    expect(wake).toHaveBeenCalledTimes(2);
  });

  it('onChange: один вызов на push без рекурсии, если подписчик зовёт layout(); end() и отписка', () => {
    const c = createCore();
    let depth = 0, max = 0, calls = 0;
    const off = c.onChange(() => { calls++; max = Math.max(max, ++depth); c.layout(400); depth--; });
    c.push('$x = "a"\n');
    expect(calls).toBe(1);
    c.push('root = Stack([TextContent($x)])\n');
    c.end();
    expect(calls).toBe(3);
    expect(max).toBe(1);
    off();
    c.push(' ');
    expect(calls).toBe(3);
  });

  it('Input: selectionEnd из HostEvent input попадает в props; без него — как раньше', () => {
    const c = createCore();
    c.reset('root = Stack([Input("p", "P", "text", null, "hello world")])\n');
    const key = input(c, 'P').key;
    expect(input(c, 'P').props).not.toHaveProperty('selectionEnd');
    c.dispatch({ type: 'input', key, value: 'hello world', caret: 2, selectionEnd: 5 });
    expect(input(c, 'P').props).toMatchObject({ caret: 2, selectionEnd: 5 });
    c.dispatch({ type: 'input', key, value: 'hello', caret: 2, selectionEnd: 50 });
    expect(input(c, 'P').props.selectionEnd).toBe(5); // не длиннее текста
    c.dispatch({ type: 'input', key, value: 'hello', caret: 3 });
    expect(input(c, 'P').props).not.toHaveProperty('selectionEnd');
    expect(input(c, 'P').props.caret).toBe(3);
  });

  it('Ctx.local: ключ по componentId, переживает перерисовки и setKit, сбрасывается reset()', () => {
    const c = createCore();
    const prog = '$p = "init"\n$r = "init"\nroot = Stack([Input("p", "P", "text", null, $p), Input("r", "R", "text", null, $r)])\n';
    c.reset(prog);
    expect(input(c, 'P').props.caret).toBe(4);
    c.dispatch({ type: 'input', key: input(c, 'P').key, value: 'zz', caret: 1 });
    c.setKit(stubKit({ space: 4 }));
    expect(input(c, 'P').props).toMatchObject({ text: 'zz', caret: 1 });
    expect(input(c, 'R').props.caret).toBe(4); // другой componentId — своё значение
    c.reset(prog);
    expect(input(c, 'P').props).toMatchObject({ text: 'init', caret: 4 });
  });

  it('Ctx.local: Select хранит open между перерисовками', () => {
    const c = createCore();
    c.reset('root = Stack([Select("s", [SelectItem("One", "1")], "pick")])\n');
    c.dispatch({ type: 'click', key: byLabel(c.layout(400), 'pick').key });
    c.setKit(stubKit({ space: 3 }));
    expect(c.layout(400).nodes.some((n) => n.primitive === 'MenuItem')).toBe(true);
  });

  it('Ctx.field: $binding; поле формы живёт в своей форме, одноимённое вне формы не меняется', () => {
    const c = createCore();
    c.reset(FORM);
    c.dispatch({ type: 'input', key: input(c, 'bound').key, value: 'zz', caret: 2 });
    expect(c.state().$q).toBe('zz');
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'input', key: input(c, 'inform').key, value: 'a@b', caret: 3 });
    expect(wake).toHaveBeenCalled();
    expect(input(c, 'inform').props.text).toBe('a@b');
    expect(input(c, 'loose').props.text).toBe('');
    expect(input(c, 'o2').props.text).toBe('');
  });

  it('Ctx.children: одиночный элемент в пропсе (FormControl.input, Form.buttons); не-элементы пропускаются', () => {
    const c = createCore();
    c.reset('root = Stack([Form("f", Buttons([Button("Go", @ToAssistant("go"))]), [FormControl("L", Input("e", "em", "text"))]), "str", 5, null])\n');
    const s = c.layout(400);
    expect(sceneProblems(s)).toEqual([]);
    expect(byLabel(s, 'Go')).toBeDefined();
    expect(byLabel(s, 'em')).toBeDefined();
  });

  it('push зовёт onChange; отписка работает', () => {
    const c = createCore();
    const wake = vi.fn();
    const off = c.onChange(wake);
    c.push('root = Stack([])');
    expect(wake).toHaveBeenCalledTimes(1);
    off();
    c.push(' ');
    expect(wake).toHaveBeenCalledTimes(1);
  });

  it('focus/blur меняют focusedKey и зовут onChange; change идёт в on.change; неизвестный ключ не бросает', () => {
    const c = done();
    const key = byLabel(c.layout(400), 'Save').key;
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'focus', key });
    expect(c.focusedKey()).toBe(key);
    expect(wake).toHaveBeenCalledTimes(1);
    c.dispatch({ type: 'blur', key });
    expect(c.focusedKey()).toBeNull();
    c.dispatch({ type: 'focus', key });
    c.dispatch({ type: 'blur', key: 'чужой' });
    expect(c.focusedKey()).toBe(key); // blur по чужому ключу фокус не снимает
    c.reset(T1);
    expect(c.focusedKey()).toBeNull();
    for (const type of ['click', 'focus', 'blur'] as const) expect(() => c.dispatch({ type, key: 'нет/такого' })).not.toThrow();
    expect(() => c.dispatch({ type: 'input', key: 'нет', value: 'x', caret: 0 })).not.toThrow();
    expect(() => c.dispatch({ type: 'change', key: 'нет', value: 1 })).not.toThrow();
  });

  it('Select: клик по пункту пишет значение в $binding', () => {
    const c = createCore();
    c.reset('$v = "1"\nroot = Stack([Select("s", [SelectItem("1", "One"), SelectItem("2", "Two")], "pick", null, $v)])\n');
    click(c, 'One'); // открыть
    click(c, 'Two');
    expect(c.state().$v).toBe('2');
  });

  it('change доходит до on.change узла', () => {
    const c = createCore();
    c.reset('$v = [1]\nroot = Stack([Slider("s", "continuous", 0, 9, 1, [1], "L", null, $v)])\n');
    const key = c.layout(400).nodes.find((n) => n.primitive === 'Slider')!.key;
    c.dispatch({ type: 'change', key, value: 7 });
    expect(c.state().$v).toBe(7);
  });

  it('applyPatch: копит до done, потом mergeStatements; onChange после done; дальнейший push не теряется', () => {
    const c = done('root = Stack([TextContent("a")])\n');
    const before = c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    c.applyPatch('root = Stack([TextContent("b")', false);
    expect(wake).toHaveBeenCalledTimes(1); // фаза settled -> streaming
    expect(c.layout(400).nodes).toEqual(before.nodes);
    c.applyPatch('])\n', true);
    expect(wake).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(c.layout(400))).toContain('"b"');
    // текст кончался на "\n": следующая строка не склеивается
    const d = createCore();
    d.push('root = Stack([a, c])\na = TextContent("A")\n');
    d.applyPatch('b = TextContent("B")', true);
    d.push('c = TextContent("C")\n');
    d.end();
    expect(d.layout(400).nodes.map((n) => n.props.text)).toEqual(['A', 'C']);
    // текст кончался посреди statement: дописывание продолжает строку
    const e = createCore();
    e.push('root = Stack([a])\na = TextCon');
    e.applyPatch('', true);
    e.push('tent("A")\n');
    e.end();
    expect(e.layout(400).nodes.map((n) => n.props.text)).toEqual(['A']);
  });

  it('отказ действия: [] до end(), runtime-error после, onChange, reset чистит', async () => {
    const c = createCore();
    c.push('root = Stack([Button("Go", "x")])\n');
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'click', key: byLabel(c.layout(400), 'Go').key });
    wake.mockClear();
    await flush();
    expect(wake).toHaveBeenCalled();
    expect(c.errors()).toEqual([]);
    c.end();
    expect(c.errors().map((e) => e.code)).toEqual(['runtime-error']);
    c.reset('root = Stack([TextContent("ok")])\n');
    expect(c.errors()).toEqual([]);
  });

  it('reset: обработчики старой программы недоступны до layout()', () => {
    const c = createCore();
    c.reset('root = Stack([Button("Save", @ToAssistant("old"))])\n');
    const key = byLabel(c.layout(400), 'Save').key;
    const host = vi.fn();
    c.onHostAction(host);
    c.reset('root = Stack([Button("Save", @ToAssistant("new"))])\n');
    c.dispatch({ type: 'click', key });
    expect(host).not.toHaveBeenCalled();
  });

  it('исключение подписчика не мешает остальным и не становится ошибкой программы', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unhandled: unknown[] = [];
    const onUnh = (e: unknown) => unhandled.push(e);
    process.on('unhandledRejection', onUnh);
    try {
      const c = done();
      const key = byLabel(c.layout(400), 'Pick B').key;
      const save = byLabel(c.layout(400), 'Save').key;
      const good = vi.fn();
      const goodHost = vi.fn();
      c.onChange(() => { throw new Error('sub'); });
      c.onChange(good);
      c.onHostAction(() => { throw new Error('host'); });
      c.onHostAction(goodHost);
      c.push('\n');
      expect(good).toHaveBeenCalledTimes(1);
      good.mockClear();
      expect(() => c.dispatch({ type: 'click', key })).not.toThrow();
      await flush();
      expect(c.state().$sel).toBe('b');
      expect(good).toHaveBeenCalled();
      c.dispatch({ type: 'click', key: save });
      await flush();
      expect(goodHost).toHaveBeenCalledTimes(1);
      c.end();
      expect(c.errors().map((e) => e.code)).not.toContain('runtime-error');
      expect(unhandled).toEqual([]);
      expect(spy).toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', onUnh);
    }
  });

  it('reset гасит старый runtime: таймеры Query и поздний ответ не вызывают onChange и инструмент', async () => {
    vi.useFakeTimers();
    let release!: (v: unknown) => void;
    const calls = vi.fn();
    const c = createCore({ tools: {
      slow: () => new Promise((r) => { release = r; }),
      tick: async () => (calls(), { n: 1 }),
    } });
    c.reset('$r = Query("slow", {}, {v: "def"})\n$t = Query("tick", {}, {n: 0}, 1)\nroot = Stack([TextContent(r.v)])\n');
    c.layout(400);
    await vi.advanceTimersByTimeAsync(2500);
    const before = calls.mock.calls.length;
    expect(before).toBeGreaterThan(1);
    c.reset();
    c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    release({ v: 'late' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(wake).not.toHaveBeenCalled();
    expect(calls.mock.calls.length).toBe(before);
  });

  it('ошибка запроса: errors() после end() перерисовывает и отдаёт её; до end() пусто', async () => {
    const boom = { boom: async () => { throw new Error('упал'); } };
    const c = createCore({ tools: boom });
    c.push('$r = Query("boom", {}, {})\nroot = Stack([TextContent("x")])\n');
    c.layout(400);
    await flush();
    c.layout(400);
    expect(c.errors()).toEqual([]);
    c.end();
    await vi.waitFor(() => expect(c.errors().map((e) => e.code)).toContain('tool-error'));
  });

  it('Core реализует интерфейс', () => {
    expect(createCore().layout(100)).toEqual({ width: 100, height: 0, nodes: [], stream: { phase: 'idle' } });
  });
});

import { describe, expect, it, vi } from 'vitest';
import { sceneProblems, type Core, type Scene } from '../../src/contracts/index';
import { createCore as fromIndex } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import type { ComponentFn, Ctx, El } from '../../src/modules/core/types';
import { createCore } from '../../src/modules/core/index';

// Input в registry пока нет: подставляем тестовый, чтобы проверить Ctx.local и Ctx.field на настоящем Core
vi.mock('../../src/modules/core/components/index', async (orig) => {
  const m = await orig<typeof import('../../src/modules/core/components/index')>();
  const Input: ComponentFn = (el, ctx) => {
    const [n, setN] = ctx.local(el, 'n', 0);
    const f = ctx.field(el, String(el.props.name));
    const label = `n${n}:${String(f.value)}`;
    return { id: '', primitive: 'Input', props: { value: String(f.value ?? '') }, role: 'input', label,
      on: { click: () => setN(n + 1), input: (v) => f.set(v) }, text: { style: 'Input', text: label } };
  };
  return { ...m, renderElement: (el: El, ctx: Ctx) => m.renderElement(el, ctx, { ...m.registry, Input }) };
});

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

const cut = (s: string, sizes: number[]) => {
  const out: string[] = [];
  for (let i = 0, k = 0; i < s.length; k++) { const n = sizes[k % sizes.length]!; out.push(s.slice(i, i + n)); i += n; }
  return out;
};
const byLabel = (s: Scene, label: string) => s.nodes.find((n) => n.label === label)!;
const done = (program = T1) => { const c = createCore(); c.reset(program); return c; };

describe('createCore', () => {
  it('экспортируется из index модуля и пакета', () => {
    expect(fromIndex).toBe(createCore);
  });

  it('T1 по чанкам: сцены валидны, ключи стабильны, финал = reset(всё)', () => {
    // 1 и 7 режут и посреди строки, и посреди строкового литерала
    for (const sizes of [[1], [7], [3, 11, 2], [40]]) {
      const c = createCore();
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

  it('errors(): до end() пусто, после — unknown-component; мусор и обрыв не бросают', () => {
    const c = createCore();
    c.push(T1);
    c.layout(400);
    expect(c.errors()).toEqual([]);
    c.end();
    expect(c.errors().map((e) => e.code)).toContain('unknown-component');
    expect(c.errors()).not.toBe(c.errors());
    expect(c.layout(400).nodes.some((n) => n.primitive === 'Fallback')).toBe(true);
    for (const junk of ['}{ ))) ===', 'root = Stack([Text("обрыв', '\u0000\uD800 root =', '']) {
      const j = createCore();
      j.push(junk);
      expect(() => j.layout(300)).not.toThrow();
      j.end();
      expect(sceneProblems(j.layout(300))).toEqual([]);
      expect(() => j.errors()).not.toThrow();
    }
  });

  it('клик: @Set меняет state() и сцену, @ToAssistant идёт в onHostAction', () => {
    const c = done();
    const host = vi.fn();
    c.onHostAction(host);
    const before = c.layout(400);
    const wake = vi.fn();
    c.onChange(wake);
    c.dispatch({ type: 'click', key: byLabel(before, 'Pick B').key });
    expect(c.state().$sel).toBe('b');
    expect(wake).toHaveBeenCalled();
    const after = c.layout(400);
    expect(after).not.toBe(before);
    expect(JSON.stringify(after)).not.toEqual(JSON.stringify(before));
    c.dispatch({ type: 'click', key: byLabel(after, 'Save').key });
    expect(host).toHaveBeenCalledWith({ action: 'ToAssistant', args: ['Save order', undefined] });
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

  it('Ctx.local переживает перерисовки и setKit, сбрасывается reset(); Ctx.field пишет в $binding', () => {
    const c = createCore();
    const prog = '$q = "a"\nroot = Stack([Input("q", "", "text", null, $q)])\n';
    c.reset(prog);
    const label = () => c.layout(400).nodes.find((n) => n.primitive === 'Input')!.label;
    expect(label()).toBe('n0:a');
    const key = c.layout(400).nodes.find((n) => n.primitive === 'Input')!.key;
    c.dispatch({ type: 'click', key });
    c.setKit(stubKit({ space: 4 }));
    expect(label()).toBe('n1:a');
    c.dispatch({ type: 'input', key, value: 'xyz', caret: 3 });
    expect(c.state().$q).toBe('xyz');
    expect(label()).toBe('n1:xyz');
    c.reset(prog);
    expect(label()).toBe('n0:a');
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

  it('focus/blur меняют focusedKey; неизвестный ключ не бросает', () => {
    const c = done();
    const key = byLabel(c.layout(400), 'Save').key;
    c.dispatch({ type: 'focus', key });
    expect(c.focusedKey()).toBe(key);
    c.dispatch({ type: 'blur', key });
    expect(c.focusedKey()).toBeNull();
    for (const type of ['click', 'focus', 'blur'] as const) expect(() => c.dispatch({ type, key: 'нет/такого' })).not.toThrow();
    expect(() => c.dispatch({ type: 'input', key: 'нет', value: 'x', caret: 0 })).not.toThrow();
  });

  it('applyPatch: копит до done, потом mergeStatements', () => {
    const c = done('root = Stack([TextContent("a")])\n');
    const before = c.layout(400);
    c.applyPatch('root = Stack([TextContent("b")', false);
    expect(c.layout(400)).toBe(before);
    c.applyPatch('])\n', true);
    expect(JSON.stringify(c.layout(400))).toContain('"b"');
  });

  it('ошибка запроса: errors() после end() перерисовывает и отдаёт её; ошибка действия — runtime-error', async () => {
    const c = createCore({ tools: { boom: async () => { throw new Error('упал'); } } });
    const early = createCore({ tools: { boom: async () => { throw new Error('упал'); } } });
    early.push('$r = Query("boom", {}, {})\nroot = Stack([TextContent("x")])\n');
    early.layout(400);
    await new Promise((r) => setTimeout(r, 0));
    early.layout(400);
    expect(early.errors()).toEqual([]);
    early.end();
    await vi.waitFor(() => expect(early.errors().length).toBeGreaterThan(0));
    c.reset('$r = Query("boom", {}, {})\nroot = Stack([TextContent("x")])\n');
    c.layout(400);
    await vi.waitFor(() => expect(c.errors().length).toBeGreaterThan(0));
    const a = createCore();
    a.onHostAction(() => { throw new Error('хост упал'); });
    a.push('root = Stack([Button("Go", @ToAssistant("hi"))])\n');
    a.dispatch({ type: 'click', key: byLabel(a.layout(400), 'Go').key });
    await new Promise((r) => setTimeout(r, 0));
    expect(a.errors()).toEqual([]); // до end() пусто, даже если ошибка уже есть
    a.end();
    await vi.waitFor(() => expect(a.errors().map((e) => e.code)).toContain('runtime-error'));
  });

  it('Core реализует интерфейс', () => {
    const c: Core = createCore();
    expect(c.layout(100)).toEqual({ width: 100, height: 0, nodes: [] });
  });
});

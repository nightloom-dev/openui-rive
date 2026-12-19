import fs from 'node:fs';
import path from 'node:path';
import { isElementNode, isReactiveSchema, resolveStateField, type ActionEvent, type ElementNode } from '@openuidev/lang-core';
import { describe, expect, it, vi } from 'vitest';
import openuiSpec from '../../spec/openui-library.json';
import { createRuntime, makeLibrary, type LibrarySpec, type Runtime } from '../../src/modules/core/runtime/index';

const FIX = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0');
const program = (c: string) => fs.readFileSync(path.join(FIX, c, 'input.oui'), 'utf8');
const fixtureSpec = JSON.parse(fs.readFileSync(path.join(FIX, 'library.json'), 'utf8')) as LibrarySpec;
const spec = openuiSpec;

type Tools = NonNullable<Parameters<typeof createRuntime>[0]['tools']>;
const kids = (root: unknown) => (root as ElementNode).props.children as ElementNode[];
const find = (n: unknown, id: string): ElementNode | undefined =>
  Array.isArray(n) ? n.map((x) => find(x, id)).find(Boolean)
  : !isElementNode(n) ? undefined
  : n.statementId === id ? n
  : Object.values(n.props).map((v) => find(v, id)).find(Boolean);
/** Перерисовывать, пока check не пройдёт (ответ инструмента приходит микротасками). */
const until = <T>(rt: Runtime, text: string, check: (d: ReturnType<Runtime['draw']>) => T) =>
  vi.waitFor(() => {
    const d = rt.draw(text, false);
    const v = check(d);
    if (!v) throw new Error('ждём');
    return d;
  });
const make = (o: { tools?: Tools; functions?: Record<string, (...a: unknown[]) => unknown> } = {}) => {
  const events: ActionEvent[] = [];
  return { events, rt: createRuntime({ spec: fixtureSpec, ...o, onAction: (e) => events.push(e) }) };
};
const click = async (rt: Runtime, text: string, id: string) => {
  const { root, view } = rt.draw(text, false);
  const b = find(root, id)!;
  await view.triggerAction(b.props.label as string, undefined, b.props.action as never);
};

describe('runtime на library.json фикстур', () => {
  it('читает $state', () => {
    const { rt } = make();
    const { root } = rt.draw(program('state/001-store-auto-declare'), false);
    expect(kids(root).map((c) => c.props.text)).toEqual(['anon', 'x']);
    expect(rt.state()).toEqual({ $v: 'x', $name: null }); // $name объявлен автоматически (null)
  });

  it('@Set меняет state() и будит subscribe; ToAssistant, OpenUrl, кастомное идут в onAction', async () => {
    const { rt, events } = make();
    const text = program('actions/002-one-action');
    const custom = program('actions/009-custom-action');
    rt.draw(text, false);
    const wake = vi.fn();
    rt.subscribe(wake);
    for (const id of ['save', 'pick', 'docs']) await click(rt, text, id);
    expect(rt.state().$sel).toBe('b');
    expect(wake).toHaveBeenCalled();
    await click(rt, custom, 'copy');
    expect(events.map((e) => [e.type, e.humanFriendlyMessage, e.params])).toEqual([
      ['continue_conversation', 'Save order', {}],
      ['open_url', '', { url: 'https://openui.com' }],
      ['CopyToClipboard', '', { text: 'hello' }],
    ]);
  });

  it('Query: до ответа defaults, после данные, смена $state перезапускает', async () => {
    const calls: unknown[] = [];
    const tools: Tools = { listTickets: async (a) => (calls.push(a), { rows: [{}, {}] }) };
    const { rt } = make({ tools });
    const text = program('actions/006-query-rerun-on-state');
    const metric = (r: { root: unknown }) => kids(r.root)[1]!.props.value;
    expect(metric(rt.draw(text, false))).toBe(0);
    const done = await until(rt, text, (d) => metric(d) === 2);
    done.view.store.set('$status', 'closed');
    await vi.waitFor(() => {
      rt.draw(text, false);
      expect(calls).toHaveLength(2);
    });
    expect(calls).toEqual([{ status: 'open' }, { status: 'closed' }]);
  });

  it('Query: отказ инструмента попадает в errors()', async () => {
    const { rt } = make({ tools: { listTickets: async () => { throw new Error('boom'); } } });
    const text = program('actions/006-query-rerun-on-state');
    rt.draw(text, false);
    await vi.waitFor(() => {
      rt.draw(text, false);
      expect(rt.errors().map((e) => e.message).join()).toContain('boom');
    });
    expect(rt.errors()[0]).toEqual({ code: 'tool-error', statementId: 'tickets', message: expect.any(String) });
  });

  it('функция из options.functions получает позиционные аргументы в порядке schema', () => {
    const upper = vi.fn((t: unknown) => String(t).toUpperCase());
    const { rt } = make({ functions: { Upper: upper } });
    expect(kids(rt.draw(program('evaluation/010-function-registered'), false).root)[0]!.props.text).toBe('HI');
    expect(upper).toHaveBeenCalledWith('hi');
    // порядок берётся из params.properties: меняем схему на два аргумента
    const two = structuredClone(fixtureSpec);
    two.schema.functions!.Upper!.params = { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } } as never;
    const join = vi.fn((a: unknown, b: unknown) => `${a}-${b}`);
    const r2 = createRuntime({ spec: two, functions: { Upper: join }, onAction() {} });
    expect(kids(r2.draw('root = Stack([Text(@Upper("x", "y"))])\n', false).root)[0]!.props.text).toBe('x-y');
  });

  it('Input с $binding: resolveStateField.setValue пишет в store', () => {
    const { rt } = make();
    const text = program('state/002-binding-two-way');
    const { root, view } = rt.draw(text, false);
    const input = find(root, 'search')!;
    const field = resolveStateField(
      input.props.name as string, input.props.value, view.store, view.evaluationContext,
      (n: string) => view.getFieldValue(undefined, n), (n: string, v: unknown) => view.setFieldValue(undefined, 'input', n, v),
    );
    expect(field.isReactive).toBe(true);
    field.setValue('late');
    expect(rt.state().$query).toBe('late');
    expect(kids(rt.draw(text, false).root)[1]!.props.text).toBe('You typed: late');
  });

  it('draw во время стрима (обрыв посреди строки) не бросает', () => {
    const { rt } = make();
    expect(() => {
      rt.draw('root = Stack([Text("hel', true);
      rt.draw('root = Stack([Text("hello"), Te', true);
    }).not.toThrow();
  });

  it('state() отдаёт только $-переменные, поле формы остаётся в store', () => {
    const { rt } = make();
    const { view } = rt.draw(program('state/003-form-scope'), false);
    view.setFieldValue('contact', 'Input', 'email', 'a@b');
    expect(JSON.stringify(view.store.getSnapshot())).toContain('a@b');
    const keys = Object.keys(rt.state());
    expect(keys.every((k) => k.startsWith('$'))).toBe(true);
    expect(JSON.stringify(rt.state())).not.toContain('a@b');
  });

  it('отписка из subscribe: callback больше не зовётся', () => {
    const { rt } = make();
    const text = program('actions/002-one-action');
    const { view } = rt.draw(text, false);
    const wake = vi.fn();
    const off = rt.subscribe(wake);
    view.store.set('$sel', 'y');
    expect(wake).toHaveBeenCalledTimes(1);
    off();
    view.store.set('$sel', 'z');
    expect(wake).toHaveBeenCalledTimes(1);
  });

  it('dispose снимает подписчиков и останавливает запросы', async () => {
    const calls: unknown[] = [];
    const { rt } = make({ tools: { listTickets: async (a) => (calls.push(a), { rows: [] }) } });
    const text = program('actions/006-query-rerun-on-state');
    const { view } = rt.draw(text, false);
    const wake = vi.fn();
    rt.subscribe(wake);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    rt.dispose();
    wake.mockClear();
    view.store.set('$status', 'closed');
    rt.draw(text, false);
    await Promise.resolve();
    await Promise.resolve();
    expect(wake).not.toHaveBeenCalled();
    expect(calls).toEqual([{ status: 'open' }]);
  });

  it('errors(): tool-error после ответа, очищается одним draw', async () => {
    const { rt } = make({ tools: { listTickets: async () => { throw new Error('boom'); } } });
    const text = program('actions/006-query-rerun-on-state');
    rt.draw(text, false);
    await vi.waitFor(() => {
      rt.draw(text, false);
      expect(rt.errors()).toEqual([{ code: 'tool-error', statementId: 'tickets', message: expect.any(String) }]);
    });
    rt.draw('root = Stack([Text("ok")])\n', false);
    expect(rt.errors()).toEqual([]);
  });

  it('errors(): runtime-error функции виден после первого draw', () => {
    const { rt } = make({ functions: { Upper: (t) => { if (t === 'a') throw new Error('bad'); return t; } } });
    rt.draw('$x = "a"\nroot = Stack([Text(@Upper($x))])\n', false);
    expect(rt.errors()).toEqual([{ code: 'runtime-error', message: expect.stringContaining('bad') }]);
  });

  it('errors(): excess-args, type-mismatch, missing-required стабильны между draw, при стриме пусты', () => {
    const { rt } = make({ functions: { Upper: (t) => String(t).toUpperCase() } });
    const text = program('errors/014-function-literal-args');
    const want = [
      { code: 'excess-args', statementId: 'a', message: expect.any(String) },
      { code: 'type-mismatch', statementId: 'b', message: expect.any(String) },
      { code: 'missing-required', statementId: 'c', message: expect.any(String) },
    ];
    rt.draw(text, false);
    expect(rt.errors()).toEqual(want);
    rt.draw(text, false);
    expect(rt.errors()).toEqual(want);
    rt.draw(text, true);
    expect(rt.errors()).toEqual([]); // пока идёт стрим, lang-core ошибки не отдаёт
    rt.draw(text, false);
    expect(rt.errors()).toEqual(want);
  });

  it.each(['hello world', 'root = ', '= = ='])('errors(): parse-failed на %j', (text) => {
    const { rt } = make();
    rt.draw(text, false);
    expect(rt.errors().map((e) => e.code)).toContain('parse-failed');
  });

  it('errors(): unknown-function, runtime-error из функции, no-root; после починки пусто', () => {
    const { rt } = make({ functions: { Upper: () => { throw new Error('bad'); } } });
    rt.draw(program('errors/002-unknown-function-null'), false);
    expect(rt.errors()).toEqual([{ code: 'unknown-function', statementId: 't', message: expect.any(String) }]);
    rt.draw('root = Stack([Text(@Upper("a"))])\n', false);
    expect(rt.errors()).toEqual([{ code: 'runtime-error', message: expect.stringContaining('bad') }]);
    rt.draw(program('errors/003-no-root-unresolved-root'), false);
    expect(rt.errors().map((e) => e.code)).toContain('no-root');
    rt.draw('root = Stack([Text("ok")])\n', false);
    expect(rt.errors()).toEqual([]);
  });

  it('errors() во время стрима пусты (lang-core не зовёт onError)', () => {
    const { rt } = make();
    rt.draw('root = Stack([x, Nope(1)', true);
    expect(rt.errors()).toEqual([]);
  });
});

describe('runtime на spec/openui-library.json', () => {
  it('T1: componentId у вложенных элементов', () => {
    const rt = createRuntime({ spec, onAction() {} });
    const text = 'root = Stack([card])\ncard = Card([head, TextContent("hi"), Button("Go")])\nhead = CardHeader("Title")\n';
    const { root } = rt.draw(text, false);
    expect(root!.typeName).toBe('Stack');
    const card = kids(root)[0]!;
    expect(card.componentId).toBe('card');
    expect(kids(card).map((c) => [c.typeName, c.componentId])).toEqual([
      ['CardHeader', 'head'], ['TextContent', 'card.0'], ['Button', 'card.1'],
    ]);
    expect(rt.errors()).toEqual([]);
  });

  it('makeLibrary: shape = props из $defs, reactive ровно у bindable-пропсов', () => {
    const lib = makeLibrary(spec) as unknown as { components: Record<string, { props: { shape: Record<string, object> } }> };
    const defs = (spec.schema as unknown as { $defs: Record<string, { properties?: object }> }).$defs;
    const reactive: string[] = [];
    for (const [name, c] of Object.entries(lib.components)) {
      expect(Object.keys(c.props.shape), name).toEqual(Object.keys(defs[name]?.properties ?? {}));
      for (const [k, m] of Object.entries(c.props.shape)) if (isReactiveSchema(m as never)) reactive.push(`${name}.${k}`);
    }
    expect(reactive.sort()).toEqual(
      ['Callout.visible', 'Input.value', 'TextArea.value', 'Select.value', 'DatePicker.value', 'Slider.value', 'CheckBoxGroup.value', 'RadioGroup.value', 'SwitchGroup.value', 'Modal.open'].sort(),
    );
  });

  it('неизвестный компонент: errors() с unknown-component и statementId', () => {
    const rt = createRuntime({ spec, onAction() {} });
    rt.draw('root = Stack([x])\nx = Nope("a")\n', false);
    expect(rt.errors()).toEqual([{ code: 'unknown-component', statementId: 'x', message: expect.any(String) }]);
  });
});

describe('LibrarySpec: типы', () => {
  it('функция без params — ошибка tsc', () => {
    // @ts-expect-error params обязателен: lang-core читает functions[N].params.properties
    const bad: LibrarySpec = { root: 'Stack', schema: { functions: { F: { description: 'x' } } }, components: {} };
    expect(bad.root).toBe('Stack');
  });
});

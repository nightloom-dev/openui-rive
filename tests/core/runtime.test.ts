import fs from 'node:fs';
import path from 'node:path';
import { isElementNode, resolveStateField, type ActionEvent, type ElementNode } from '@openuidev/lang-core';
import { describe, expect, it, vi } from 'vitest';
import openuiSpec from '../../spec/openui-library.json';
import { createRuntime, type LibrarySpec, type Runtime } from '../../src/modules/core/runtime/index';

const FIX = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0');
const program = (c: string) => fs.readFileSync(path.join(FIX, c, 'input.oui'), 'utf8');
const fixtureSpec = JSON.parse(fs.readFileSync(path.join(FIX, 'library.json'), 'utf8')) as LibrarySpec;
const spec = openuiSpec as unknown as LibrarySpec;

type Tools = NonNullable<Parameters<typeof createRuntime>[0]['tools']>;
const kids = (root: unknown) => (root as ElementNode).props.children as ElementNode[];
const find = (n: unknown, id: string): ElementNode | undefined =>
  Array.isArray(n) ? n.map((x) => find(x, id)).find(Boolean)
  : !isElementNode(n) ? undefined
  : n.statementId === id ? n
  : Object.values(n.props).map((v) => find(v, id)).find(Boolean);
const settle = async (rt: Runtime, text: string) => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  return rt.draw(text, false);
};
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
    expect(rt.state()).toEqual({ $v: 'x', $name: null }) // $name объявлен автоматически;
  });

  it('@Set меняет state() и будит subscribe; ToAssistant, OpenUrl, кастомное идут в onAction', async () => {
    const { rt, events } = make();
    const text = program('actions/002-one-action').replace('save, pick, docs,', 'save, pick, docs, copy,') + 'copy = Button("Copy", @CopyToClipboard("hello"))\n';
    rt.draw(text, false);
    const wake = vi.fn();
    rt.subscribe(wake);
    for (const id of ['save', 'pick', 'docs', 'copy']) await click(rt, text, id);
    expect(rt.state().$sel).toBe('b');
    expect(wake).toHaveBeenCalled();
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
    const done = await settle(rt, text);
    expect(metric(done)).toBe(2);
    done.view.store.set('$status', 'closed');
    await settle(rt, text);
    expect(calls).toEqual([{ status: 'open' }, { status: 'closed' }]);
  });

  it('Query: отказ инструмента попадает в errors()', async () => {
    const { rt } = make({ tools: { listTickets: async () => { throw new Error('boom'); } } });
    const text = program('actions/006-query-rerun-on-state');
    rt.draw(text, false);
    await settle(rt, text);
    expect(rt.errors().map((e) => e.message).join()).toContain('boom');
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

  it('dispose отписывает подписчиков', async () => {
    const { rt } = make();
    const text = program('actions/002-one-action');
    rt.draw(text, false);
    const wake = vi.fn();
    rt.subscribe(wake);
    rt.dispose();
    rt.draw(text, false).view.store.set('$sel', 'z');
    expect(wake).not.toHaveBeenCalled();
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

  it('неизвестный компонент: errors() с unknown-component и statementId', () => {
    const rt = createRuntime({ spec, onAction() {} });
    rt.draw('root = Stack([x])\nx = Nope("a")\n', false);
    expect(rt.errors()).toContainEqual(expect.objectContaining({ code: 'unknown-component', statementId: 'x' }));
  });
});

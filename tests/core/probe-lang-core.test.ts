// Проба L1p (AC-0.2): что даёт @openuidev/lang-core 1.3 без фреймворка. Примеры из
// docs/architecture/contracts/lang-core.md взяты отсюда. Эталон: lang-core/src/__tests__/conformance*.test.ts
// и runtime/renderer/__tests__/{headless,conformance.interactions}.ts в thesysdev/openui.
// zod здесь НЕ импортируется нигде, кроме теста «zod» (проверка z.fromJSONSchema для ADR).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';
import {
  createParser,
  createStreamingParser,
  isElementNode,
  markReactive,
  parseExpression,
  resolveStateField,
  split,
  tokenize,
  type ASTNode,
  type ActionEvent,
  type ElementNode,
  type LibraryJSONSchema,
  type ParseResult,
} from '@openuidev/lang-core';
import { createRendererRuntime } from '@openuidev/lang-core/runtime';

const FIX = path.resolve(import.meta.dirname, '../conformance/fixtures/1.0');
const program = (c: string) => fs.readFileSync(path.join(FIX, c, 'input.oui'), 'utf8');
const readJson = (...p: string[]) => JSON.parse(fs.readFileSync(path.join(FIX, ...p), 'utf8'));

type Dict = Record<string, unknown>;
interface LibraryJson {
  root: string;
  schema: LibraryJSONSchema & { $defs: Record<string, { properties?: Dict }> };
  components: Record<string, { signature: string; description: string }>;
}
const lib: LibraryJson = readJson('library.json');
const schema = lib.schema;

// ── Library-подобный объект без zod и без createLibrary ──
// Рантайм читает у Library только: root, toJSONSchema(), components[name].props.shape[key]
// (только ради маркера reactive), functions[name].fn. Маркер reactive — WeakSet по объекту.
const FUNCTIONS: Record<string, (args: Dict) => unknown> = {
  Upper: ({ text }) => String(text ?? '').toUpperCase(),
};
function makeLibrary(json: LibraryJson) {
  const components = Object.fromEntries(
    Object.entries(json.components).map(([name, { signature }]) => {
      const bindable = new Set([...signature.matchAll(/(\w+)\??: \$binding</g)].map((m) => m[1]));
      const shape = Object.fromEntries(
        Object.keys(json.schema.$defs[name]?.properties ?? {}).map((key) => {
          const marker = {};
          if (bindable.has(key)) markReactive(marker);
          return [key, marker];
        }),
      );
      return [name, { props: { shape } }];
    }),
  );
  const functions = Object.fromEntries(
    Object.keys(json.schema.functions ?? {}).map((n) => [n, { fn: FUNCTIONS[n] }]),
  );
  return { root: json.root, components, functions, toJSONSchema: () => json.schema };
}

// ── Headless-цикл: render → mount/commit → render (как headless.ts эталона) ──
function createHost(opts: {
  toolProvider?: Record<string, (args: Dict) => Promise<unknown>>;
  onAction?: (e: ActionEvent) => void;
}) {
  let response = '';
  let isStreaming = false;
  const runtime = createRendererRuntime({
    library: makeLibrary(lib) as never,
    toolProvider: () => opts.toolProvider,
    callbacks: () => ({ onAction: opts.onAction }),
  });
  let mounted = false;
  let dirty = 0;
  runtime.subscribe(() => dirty++); // store/query изменились: хост перерисует
  const draw = () => {
    runtime.render(response, isStreaming);
    if (mounted) runtime.commit();
    else {
      mounted = true;
      runtime.mount();
    }
    return runtime.render(response, isStreaming);
  };
  return {
    runtime,
    get dirty() {
      return dirty;
    },
    update(text: string, streaming = false) {
      response = text;
      isStreaming = streaming;
      return draw();
    },
    redraw: draw,
    // только микротаски: промисы toolProvider и перерисовка по subscribe; setTimeout не нужен
    async settle() {
      for (let i = 0; i < 20; i++) await Promise.resolve();
      return draw();
    },
  };
}

/** Найти элемент по statementId (стабильный id Button/Input) в вычисленном дереве. */
function findById(node: unknown, id: string): ElementNode | undefined {
  if (Array.isArray(node)) return node.map((n) => findById(n, id)).find(Boolean);
  if (!isElementNode(node)) return undefined;
  if (node.statementId === id) return node;
  return Object.values(node.props).map((v) => findById(v, id)).find(Boolean);
}

describe('streaming parser (streaming/001-worked-example)', () => {
  const chunks: string[] = readJson('streaming/001-worked-example/chunks.json');
  const expected = readJson('streaming/001-worked-example/expected.json');

  it('push() не бросает, результат валиден после каждого чанка; в конце равен batch', () => {
    const parser = createStreamingParser(schema, lib.root);
    chunks.forEach((chunk, i) => {
      const r = parser.push(chunk, i === chunks.length - 1);
      expect(r.meta).toBeDefined();
      expect(r.root === null || isElementNode(r.root)).toBe(true);
      expect(Array.isArray(r.meta.unresolved)).toBe(true);
    });
    const streamed = parser.getResult(true);
    const batch = createParser(schema, lib.root).parse(chunks.join(''));
    expect(streamed).toEqual(batch);
    expect(streamed.meta.incomplete).toBe(expected.incomplete);
    expect(streamed.meta.errors).toEqual([]);
    expect(streamed.meta.unresolved).toEqual([]);
    expect(streamed.queryStatements.map((q) => q.statementId)).toEqual(['tickets']);
  });

  it('все streaming-кейсы: после конца стрима = batch склейки', () => {
    const dirs = fs.readdirSync(path.join(FIX, 'streaming'), { withFileTypes: true });
    for (const d of dirs.filter((x) => x.isDirectory())) {
      const cs: string[] = readJson('streaming', d.name, 'chunks.json');
      const parser = createStreamingParser(schema, lib.root);
      cs.forEach((c, i) => parser.push(c, i === cs.length - 1));
      expect(parser.getResult(true), d.name).toEqual(createParser(schema, lib.root).parse(cs.join('')));
    }
  });
});

describe('ElementNode и неразрешённые ссылки (R-6)', () => {
  const text = 'root = Stack([a, Text("x"), b])\na = Text("A", "heading")\n';
  const result: ParseResult = createParser(schema, lib.root).parse(text);

  it('statementId у верхнеуровневых, componentId у всех; неразрешённая ссылка выпадает из массива', () => {
    const kids = (result.root!.props.children as ElementNode[]);
    expect(result.root!.statementId).toBe('root');
    expect(kids.map((k) => k.componentId)).toEqual(['a', 'root.0']);
    expect(kids.map((k) => k.statementId)).toEqual(['a', undefined]); // inline-элемент: нет statementId
    expect(result.meta.unresolved).toEqual(['b']); // только имена, без позиций
  });

  it('позиция слота выводится публичным tokenize/split/parseExpression (путь: statement, индексы)', () => {
    const defined = new Set(split(tokenize(text)).map((s) => s.id));
    const slots: { statementId: string; path: (string | number)[]; ref: string }[] = [];
    const walk = (n: ASTNode, statementId: string, p: (string | number)[]) => {
      if (n.k === 'Ref' && !defined.has(n.n)) slots.push({ statementId, path: p, ref: n.n });
      if (n.k === 'Arr') n.els.forEach((e, i) => walk(e, statementId, [...p, i]));
      if (n.k === 'Comp') n.args.forEach((e, i) => walk(e, statementId, [...p, i]));
    };
    for (const s of split(tokenize(text))) walk(parseExpression(s.tokens), s.id, []);
    // Stack(args[0] = Arr), слот b — индекс 2 в массиве children
    expect(slots).toEqual([{ statementId: 'root', path: [0, 2], ref: 'b' }]);
  });

  it('при стриме ссылка видна в meta.unresolved до прихода определения', () => {
    const p = createStreamingParser(schema, lib.root);
    expect(p.push('root = Stack([Card([a]), b])\n').meta.unresolved).toEqual(['a', 'b']);
    expect(p.push('a = Text("A")\nb = Text("B")\n', true).meta.unresolved).toEqual([]);
  });
});

describe('стабильность id при стриме', () => {
  it('componentId inline-элементов не меняется при дописывании текста по чанкам', () => {
    const chunks = ['root = Stack([Text("a"), Stack([Text("b")', ']), Text("c")])\n', 'x = Text("late")\n'];
    const p = createStreamingParser(schema, lib.root);
    const ids = (n: unknown): string[] =>
      !isElementNode(n) ? [] : [n.componentId!, ...Object.values(n.props).flatMap((v) => (Array.isArray(v) ? v.flatMap(ids) : ids(v)))];
    let prev: string[] = [];
    for (const [i, c] of chunks.entries()) {
      const cur = ids(p.push(c, i === chunks.length - 1).root);
      // уже виденные id остаются на своих местах; новые только добавляются
      expect(cur.slice(0, prev.length).filter((id) => prev.includes(id))).toEqual(prev.filter((id) => cur.includes(id)));
      prev = cur;
    }
    expect(prev).toEqual(["root","root.0","root.1","root.2","root.3"]);
  });
});

describe('renderer runtime без фреймворка (hand-made Library, без zod)', () => {
  it('читает $state и вычисляет props; @Upper через functions[].fn', () => {
    const host = createHost({});
    const { tree, view } = host.update(
      // свой кейс: в фикстурах нет программы с @Upper и $state вместе
      '$name = "ann"\nroot = Stack([Text(@Upper($name)), Text("n=" + $name)])\n',
    );
    const texts = (tree.root!.props.children as ElementNode[]).map((c) => c.props.text);
    expect(texts).toEqual(['ANN', 'n=ann']);
    expect(view.store.get('$name')).toBe('ann');
  });

  it('клик Button: @Set меняет store, ToAssistant/OpenUrl/кастомное идут в onAction', async () => {
    const events: ActionEvent[] = [];
    const host = createHost({ onAction: (e) => events.push(e) });
    // actions/002-one-action; root переопределён, чтобы добавить кнопку copy (кастомное действие)
    host.update(
      program('actions/002-one-action').replace('root = Stack([save, pick, docs, Text($sel)])', 'root = Stack([save, pick, docs, copy, Text($sel)])') +
        'copy = Button("Copy", @CopyToClipboard("hello"))\n',
    );
    const click = async (id: string) => {
      const { view, tree } = host.redraw();
      const b = findById(tree.root, id)!;
      await view.triggerAction(b.props.label as string, undefined, b.props.action as never);
    };
    await click('save');
    await click('pick');
    await click('docs');
    await click('copy');
    const next = await host.settle();
    expect(next.view.store.get('$sel')).toBe('b');
    expect((next.tree.root!.props.children as ElementNode[]).at(-1)!.props.text).toBe('b');
    expect(events.map((e) => [e.type, e.humanFriendlyMessage, e.params])).toEqual([
      ['continue_conversation', 'Save order', {}],
      ['open_url', '', { url: 'https://openui.com' }],
      ['CopyToClipboard', '', { text: 'hello' }],
    ]);
    expect(host.dirty).toBeGreaterThan(0); // subscribe() сработал на изменение store
  });

  it('ввод: Input с $binding пишет в store, новое дерево отражает значение', async () => {
    const host = createHost({});
    const { view, tree } = host.update(program('state/002-binding-two-way'));
    const input = findById(tree.root, 'search')!;
    const field = resolveStateField(
      input.props.name as string,
      input.props.value,
      view.store,
      view.evaluationContext,
      (n: string) => view.getFieldValue(undefined, n),
      (n: string, v: unknown) => view.setFieldValue(undefined, 'input', n, v),
    );
    expect(field.isReactive).toBe(true); // маркер reactive на Input.value сохранил $binding
    field.setValue('late');
    const next = await host.settle();
    expect(next.view.store.get('$query')).toBe('late');
    expect((next.tree.root!.props.children as ElementNode[])[1]!.props.text).toBe('You typed: late');
  });

  it('Query идёт через toolProvider; смена $state перезапускает запрос', async () => {
    const calls: unknown[] = [];
    const host = createHost({
      toolProvider: {
        listTickets: async (args) => (calls.push(args), { rows: [{ id: 1 }, { id: 2 }] }),
      },
    });
    const first = host.update(program('actions/006-query-rerun-on-state'));
    expect((first.tree.root!.props.children as ElementNode[])[1]!.props.value).toBe(0); // defaults
    const settled = await host.settle();
    expect((settled.tree.root!.props.children as ElementNode[])[1]!.props.value).toBe(2);
    settled.view.store.set('$status', 'closed');
    await host.settle();
    expect(calls).toEqual([{ status: 'open' }, { status: 'closed' }]);
  });

  it('Mutation: @Run(mutation) вызывает toolProvider с вычисленными аргументами (actions/007)', async () => {
    const calls: unknown[] = [];
    const events: ActionEvent[] = [];
    const host = createHost({
      toolProvider: { createTicket: async (args) => (calls.push(args), { id: 7 }) },
      onAction: (e) => events.push(e),
    });
    const { view, tree } = host.update(program('actions/007-mutation-run'));
    const b = findById(tree.root, 'create')!;
    await view.triggerAction(b.props.label as string, undefined, b.props.action as never);
    await host.settle();
    expect(calls).toEqual([{ title: 'Bug' }]);
    expect(events.map((e) => e.type)).toEqual(['continue_conversation']);
  });

  it('стрим через runtime: render(text, isStreaming=true) не бросает, root появляется по чанкам', () => {
    const host = createHost({});
    const chunks: string[] = readJson('streaming/001-worked-example/chunks.json');
    let acc = '';
    for (const c of chunks) {
      acc += c;
      const { tree } = host.update(acc, true);
      expect(tree.root === null || isElementNode(tree.root)).toBe(true);
    }
    expect(host.update(acc, false).tree.root!.typeName).toBe('Stack');
  });
});

describe('zod (только для ADR: нужен ли он)', () => {
  it('z.fromJSONSchema разбирает $defs компонента и сохраняет порядок ключей', () => {
    const input = schema.$defs.Input;
    const s = z.fromJSONSchema({ ...(input as object), $defs: schema.$defs } as never) as z.ZodObject;
    expect(Object.keys(s.shape)).toEqual(['name', 'placeholder', 'value', 'rules']);
  });

  it('маркер reactive в JSON Schema отсутствует: только signature "$binding<"', () => {
    expect(JSON.stringify(schema.$defs.Input)).not.toContain('binding');
    expect(lib.components.Input!.signature).toContain('value?: $binding<string>');
  });
});

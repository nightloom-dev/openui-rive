// Canonical L1 JSON (tests/conformance/fixtures/1.0/README.md) and comparison according to its rules.
// Ported from thesysdev/openui packages/lang-core/src/__tests__/conformance.test.ts
// (MIT, Copyright (c) 2011-2024 Thesys Inc.), commit 760f25fabadb57c8467f754ab72f43277840d95c.
//
// Pipeline: root, errors, and state go through createRuntime (src/modules/core/runtime). Parse metadata that
// Runtime does not expose directly is taken from lang-core, matching the reference runner: unresolved/orphans/incomplete
// from runtime.parseResult().meta (the same ParseResult built by Runtime); errorObjects from meta.errors (parser);
// statements from mergeStatements; Set action AST evaluation via evaluate over Runtime's view.evaluationContext.
import { isDeepStrictEqual } from 'node:util';
import { evaluate, jsonToOpenUI, mergeStatements, type ElementNode, type Library } from '@openuidev/lang-core';
import type { LibrarySpec } from '../../src/contracts';
import { createRuntime, makeLibrary } from '../../src/modules/core/runtime';

type Dict = Record<string, unknown>;
type Call = { params: { properties?: Dict } };
export type Canonical = Dict & { tree: ElementNode | null };

/** Function implementations for library.json supplied by the runner. Positional args ordered by schema.functions. */
export const FUNCTIONS = { Upper: (text: unknown) => String(text ?? '').toUpperCase() };

export function createHarness(spec: LibrarySpec) {
  const library: Library = makeLibrary(spec, FUNCTIONS);
  const actionParams = Object.fromEntries(
    Object.entries((spec.schema.actions ?? {}) as Record<string, Call>).map(([n, a]) => [n, Object.keys(a.params.properties ?? {})]),
  );
  const json = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const same = (a: unknown, b: unknown) => isDeepStrictEqual(json(a), json(b));

  type Ev = (ast: unknown) => unknown;
  function summarizeAction(s: Dict, ev: Ev): Dict {
    switch (s.type) {
      case 'continue_conversation':
        return { action: 'ToAssistant', args: s.context == null ? [s.message] : [s.message, s.context] };
      case 'open_url':
        return { action: 'OpenUrl', args: [s.url] };
      case 'set':
        return { action: 'Set', args: [s.target, ev(s.valueAST) ?? null] };
      case 'reset':
        return { action: 'Reset', args: s.targets };
      case 'run':
        return { action: 'Run', args: [s.statementId] };
      default: {
        const params = (s.params as Dict) ?? {};
        const keys = actionParams[s.name as string] ?? Object.keys(params);
        return { action: s.name, args: keys.map((k) => summarize(params[k], ev)) };
      }
    }
  }
  function summarize(v: unknown, ev: Ev): unknown {
    if (v == null || typeof v !== 'object') return v ?? null;
    if (Array.isArray(v)) return v.map((x) => summarize(x, ev));
    const o = v as Dict;
    if (o.type === 'element') {
      const props = Object.entries(o.props as Dict)
        .map(([k, pv]) => [k, summarize(pv, ev)])
        .filter(([, s]) => s !== null);
      return { type: o.typeName, props: Object.fromEntries(props) };
    }
    if (Array.isArray(o.steps)) return { actions: (o.steps as Dict[]).map((s) => summarizeAction(s, ev)) };
    if (o.__reactive === 'assign') return { $binding: o.target };
    return Object.fromEntries(Object.entries(o).map(([k, pv]) => [k, summarize(pv, ev)]));
  }

  /** Canonical result of text via Runtime; chunks = stream (draw on each prefix), otherwise batch. */
  function run(input: string | string[], statements?: string[]): Canonical {
    const rt = createRuntime({ spec, functions: FUNCTIONS, onAction: () => {} });
    try {
      let out: ReturnType<typeof rt.draw>;
      if (typeof input === 'string') out = rt.draw(input, false);
      else {
        let acc = '';
        input.forEach((c, i) => {
          acc += c;
          if (i < input.length - 1) rt.draw(acc, true);
        });
        out = rt.draw(acc, false); // end of stream
      }
      const result = rt.parseResult()!;
      const ctx = out.view.evaluationContext;
      return {
        tree: out.root as unknown as ElementNode | null,
        root: summarize(out.root, (ast) => evaluate(ast as never, ctx)),
        errors: rt.errors().map(({ code, statementId }) => ({ code, statementId })),
        errorObjects: result.meta.errors.map((e) => ({ source: 'parser', ...e, path: e.path || undefined })),
        unresolved: result.meta.unresolved,
        orphans: result.meta.orphaned,
        incomplete: result.meta.incomplete,
        state: json(rt.state()),
        statements,
      };
    } finally {
      rt.dispose();
    }
  }

  /** Each expected entry claims a matching actual entry by listed keys (without statementId, matches any). */
  function claims(expected: Dict[], actual: object[]): boolean {
    const pool = [...actual] as Dict[];
    return [...expected]
      .sort((a, b) => Object.keys(b).length - Object.keys(a).length)
      .every((e) => {
        const i = pool.findIndex((a) => Object.entries(e).every(([k, v]) => same(v, a[k] ?? null)));
        return i !== -1 && pool.splice(i, 1).length === 1;
      });
  }
  const asSet = (xs: unknown) => (Array.isArray(xs) ? [...new Set(xs)].sort() : xs);
  const COMPARE: Record<string, (want: unknown, got: unknown) => boolean> = {
    root: same,
    errors: (w, g) => (w as Dict[]).length === (g as Dict[]).length && claims(w as Dict[], g as Dict[]),
    unresolved: (w, g) => same(asSet(w), asSet(g)),
    orphans: (w, g) => same(asSet(w), asSet(g)),
    incomplete: same,
    state: same,
    statements: same,
    errorObjects: (w, g) => claims(w as Dict[], g as Dict[]),
  };
  const OPTIONAL = ['state', 'statements', 'errorObjects'];

  function diff(expected: Dict, actual: Canonical): string[] {
    return Object.entries(COMPARE)
      .filter(([k, ok]) => (k in expected || !OPTIONAL.includes(k)) && !ok(expected[k], actual[k]))
      .map(([k]) => `${k}: expected ${JSON.stringify(expected[k])}, got ${JSON.stringify(actual[k])}`);
  }

  /** All diffs for a case; patch = editing, chunks = stream (also compared against concatenated batch). */
  function check(id: string, files: { input?: string; patch?: string; chunks?: string[] }, expected: Dict): string[] {
    const roundtrip = (c: Canonical, label: string) => {
      if (!id.includes('-roundtrip-') || !c.tree) return [];
      const text = jsonToOpenUI(c.tree, library);
      const again = run(text).root;
      return same(again, expected.root) ? [] : [`${label}roundtrip: ${JSON.stringify(text)} parses to ${JSON.stringify(again)}`];
    };
    if (files.chunks) {
      const streamed = run(files.chunks);
      const batch = run(files.chunks.join(''));
      return [
        ...diff(expected, streamed).map((d) => `streamed ${d}`),
        ...diff(expected, batch).map((d) => `batch ${d}`),
        ...roundtrip(streamed, 'streamed '),
        ...roundtrip(batch, 'batch '),
      ];
    }
    if (files.patch === undefined) {
      const c = run(files.input!);
      return [...diff(expected, c), ...roundtrip(c, '')];
    }
    const merged = mergeStatements(files.input!, files.patch);
    const statements = merged.split('\n').flatMap((l) => /^(\$?\w+)\s*=(?!=)/.exec(l)?.[1] ?? []);
    const c = run(merged, statements);
    return [...diff(expected, c), ...roundtrip(c, '')];
  }

  return { check, same };
}

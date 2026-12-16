// Тонкий host-цикл над renderer runtime lang-core: render -> mount/commit -> render.
import type { ActionEvent, ParseResult } from '@openuidev/lang-core';
import { createRendererRuntime, type RendererView } from '@openuidev/lang-core/runtime';
import type { CoreError, CoreOptions } from '../../../contracts/index';
import type { El } from '../types';
import { makeLibrary, type LibrarySpec } from './library';

export interface RuntimeOptions {
  spec: LibrarySpec;
  tools?: CoreOptions['tools'];
  functions?: CoreOptions['functions'];
  onAction(event: ActionEvent): void;
}

export interface Runtime {
  draw(text: string, streaming: boolean): { root: El | null; view: RendererView };
  parseResult(): ParseResult | null;
  errors(): CoreError[];
  state(): Record<string, unknown>;
  subscribe(cb: () => void): () => void;
  dispose(): void;
}

const toError = ({ code, statementId, message }: CoreError): CoreError => ({ code, statementId, message });

export function createRuntime({ spec, tools, functions, onAction }: RuntimeOptions): Runtime {
  const rt = createRendererRuntime({
    library: makeLibrary(spec, functions),
    toolProvider: () => tools,
    callbacks: () => ({ onAction }),
  });
  let mounted = false;
  const unsubs = new Set<() => void>();
  let last: ReturnType<typeof rt.render> | null = null;
  return {
    draw(text, streaming) {
      rt.render(text, streaming);
      if (mounted) rt.commit();
      else {
        mounted = true;
        rt.mount();
      }
      last = rt.render(text, streaming);
      // ElementNode lang-core структурно совместим с El
      return { root: last.tree.root as El | null, view: last.view };
    },
    parseResult: () => rt.getParseResult(),
    errors: () => [...(rt.getParseResult()?.meta.errors ?? []), ...(last?.tree.queryErrors ?? [])].map(toError),
    // ponytail: снимок store целиком, фильтр по `$`; ключи форм (без `$`) не отдаём.
    state: () => Object.fromEntries(Object.entries(last?.view.store.getSnapshot() ?? {}).filter(([k]) => k.startsWith('$'))),
    subscribe(cb) {
      const off = rt.subscribe(cb);
      unsubs.add(off);
      return () => {
        unsubs.delete(off);
        off();
      };
    },
    dispose() {
      unsubs.forEach((off) => off());
      unsubs.clear();
      rt.unmount();
    },
  };
}

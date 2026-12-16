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

export function createRuntime({ spec, tools, functions, onAction }: RuntimeOptions): Runtime {
  let errors: CoreError[] = [];
  const rt = createRendererRuntime({
    library: makeLibrary(spec, functions),
    toolProvider: () => tools,
    callbacks: () => ({
      onAction,
      // сырые поля lang-core (source, component, path, hint) наружу не отдаём
      onError: (list) => {
        errors = list.map(({ code, statementId, message }) => ({ code, statementId, message }));
      },
    }),
  });
  let mounted = false;
  let last: ReturnType<typeof rt.render> | null = null;
  return {
    draw(text, streaming) {
      // Оборванный escape (`\`, `\u00e`) ломает JSON.parse строки в токенизаторе lang-core, и вся строка уходит сырой: ключи
      // Markdown-блоков пропадают (AC-4). Нечётное число слэшей в хвосте — последний начинает недописанный escape: срезаем.
      const m = streaming ? /(\\+)(u[0-9a-fA-F]{0,3})?$/.exec(text) : null;
      if (m && m[1]!.length % 2) text = text.slice(0, m.index + m[1]!.length - 1);
      rt.render(text, streaming);
      if (mounted) rt.commit();
      else {
        mounted = true;
        rt.mount();
      }
      last = rt.render(text, streaming);
      rt.commit(); // onError зовётся только из commit: без него errors() отстаёт на один draw
      // ElementNode lang-core структурно совместим с El
      return { root: last.tree.root as El | null, view: last.view };
    },
    parseResult: () => rt.getParseResult(),
    // Последний список из callbacks.onError (разбор, runtime-error, ошибки запросов); `[]`, когда ушли.
    // Ошибка запроса появляется после перерисовки по subscribe: без draw список не обновится.
    errors: () => errors,
    // ponytail: снимок store целиком, фильтр по `$`; ключи форм (без `$`) не отдаём.
    state: () => Object.fromEntries(Object.entries(last?.view.store.getSnapshot() ?? {}).filter(([k]) => k.startsWith('$'))),
    subscribe: (cb) => rt.subscribe(cb),
    // После dispose рантайм одноразовый: unmount снимает подписки и менеджер запросов, draw больше не звать.
    dispose: () => rt.unmount(),
  };
}

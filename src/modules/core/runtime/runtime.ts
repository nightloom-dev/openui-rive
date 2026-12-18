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

/** Хвост стрима, который рисуется: без оборванного escape, оборванного оператора и незавершённого переопределения (ghostPlan разбирает тот же текст). */
export function streamText(text: string): string {
  // Оборванный escape (`\`, `\u00e`) ломает JSON.parse строки в токенизаторе lang-core, и вся строка уходит сырой: ключи
  // Markdown-блоков пропадают (AC-4). Нечётное число слэшей в хвосте — последний начинает недописанный escape: срезаем.
  const m = /(\\+)(u[0-9a-fA-F]{0,3})?$/.exec(text);
  if (m && m[1]!.length % 2) text = text.slice(0, m.index + m[1]!.length - 1);
  // Оборванный бинарный оператор после операнда (одиночный `/` — начало `//`): выражение не завершено, но root перестаёт быть вызовом (AC-4).
  // Режем только оператор, пробелы остаются: иначе потоковый парсер lang-core сбрасывается на каждом кадре.
  // ponytail: кавычки считаем без учёта `\"` и `'`; upgrade — tokenize
  const op = /(?<=[\w)\]"])[ \t]*[-+*/%?&|.<>=!:]+[ \t]*$/.exec(text);
  if (op) {
    const cut = op.index + /^[ \t]*/.exec(op[0])![0].length;
    if (text.slice(0, cut).split('"').length % 2) text = text.slice(0, cut);
  }
  // Незавершённое (без перевода строки) переопределение имени держит прежнее определение: последнее побеждает, только когда допишется.
  // ponytail: потолок — statement, продолжающийся на следующих строках без скобок (bug openui_rive-0et.28); upgrade — границы из split(tokenize)
  const nl = text.lastIndexOf('\n'), name = /^\s*([$\w]+)\s*=/.exec(text.slice(nl + 1))?.[1];
  return name && text.slice(0, nl + 1).split('\n').some((l) => /^\s*([$\w]+)\s*=/.exec(l)?.[1] === name) ? text.slice(0, nl + 1) : text;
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
      if (streaming) text = streamText(text);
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

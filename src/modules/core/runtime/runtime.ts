// Тонкий host-цикл над renderer runtime lang-core: render -> mount/commit -> render.
import type { ActionEvent, ParseResult } from '@openuidev/lang-core';
import { createRendererRuntime, type RendererView } from '@openuidev/lang-core/runtime';
import type { CoreError, CoreOptions, LibrarySpec } from '../../../contracts/index.js';
import type { El } from '../types';
import { makeLibrary } from './library';

export interface RuntimeOptions {
  spec: LibrarySpec;
  tools?: CoreOptions['tools'];
  functions?: CoreOptions['functions'];
  onAction(event: ActionEvent): void;
  /** Снимок store прежнего runtime (смена библиотеки): кладётся после mount. */
  restore?: Record<string, unknown>;
}

export interface Runtime {
  draw(text: string, streaming: boolean): { root: El | null; view: RendererView };
  parseResult(): ParseResult | null;
  errors(): CoreError[];
  state(): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
  /** Ставит значения в store как ввод пользователя; до первой отрисовки — откладывает до неё. */
  setState(values: Record<string, unknown>): void;
  subscribe(cb: () => void): () => void;
  dispose(): void;
}

const isHex = (c: string | undefined) => c !== undefined && /[0-9a-fA-F]/.test(c);
const ASSIGN = /^\s*([$\w]+)\s*=(?!=)/;

/** Срез оборванного escape: нечётная серия `\` в конце (возможно с `u` и до трёх hex) — последний слэш начинает недописанный escape. Линейно, в отличие от `/(\\+)(u[0-9a-fA-F]{0,3})?$/`. */
function cutEscape(text: string): string {
  let j = text.length, h = 0;
  while (h < 3 && isHex(text[j - 1])) { j--; h++; }
  const e = text[j - 1] === 'u' ? j - 1 : h ? -1 : text.length; // конец серии слэшей; hex без `u` — не escape
  if (e < 0) return text;
  let k = e;
  while (k > 0 && text[k - 1] === '\\') k--;
  return (e - k) % 2 ? text.slice(0, e - 1) : text;
}

/**
 * Хвост незавершённого переопределения: начало последнего `имя =` (в пределах 50 последних строк), уже определённого выше, пока statement не закончился.
 * Конец statement — как в split lang-core: перевод строки при нулевой глубине скобок и без открытого `?`, если дальше не начинается `?`.
 * Перевод строки в самом конце текста решает следующий символ; исключение — statement без `?`, закончившийся на `)`, `]`, `}` или кавычку (дальше `?` не ждём).
 */
function heldFrom(text: string): number {
  let s: number, end = text.length;
  for (let n = 0; ; n++) {
    s = end > 0 ? text.lastIndexOf('\n', end - 1) + 1 : 0;
    if (ASSIGN.test(text.slice(s, end))) break;
    if (s === 0 || n > 50) return -1;
    end = s - 1;
  }
  const name = ASSIGN.exec(text.slice(s))![1]!;
  const prev = new RegExp(`(^|\\n)[ \\t]*${name.replace(/\$/g, '\\$')}[ \\t]*=(?!=)`).exec(text); // самое раннее объявление имени
  if (!prev || prev.index + prev[1]!.length >= s) return -1;
  let depth = 0, tern = 0, q = false;
  const ws = /\s*(\S?)/y;
  for (let i = text.indexOf('=', s) + 1; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') { for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++; }
    else if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i) - 1; if (i < 0) return s; }
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
    else if (c === '?' && depth === 0) { tern++; q = true; }
    else if (c === ':' && depth === 0 && tern > 0) tern--;
    else if (c === '\n' && depth === 0 && tern === 0) {
      ws.lastIndex = i;
      const rest = ws.exec(text)![1]!;
      if (rest === '?') continue;
      return rest || (!q && /[)\]}"]\s*$/.test(text.slice(s, i))) ? -1 : s;
    }
  }
  return s; // перевода строки ещё нет: statement дописывается
}

/** Конец текста внутри строки (комментарии `#`, `//` пропускаются): кавычки `"` и `'`, `\` экранирует следующий символ. */
const inString = (t: string): boolean => {
  let q = '';
  for (let i = 0; i < t.length; i++) {
    if (q) { if (t[i] === '\\') i++; else if (t[i] === q) q = ''; } else if (t[i] === '"' || t[i] === "'") q = t[i]!;
    else if (t[i] === '#' || (t[i] === '/' && t[i + 1] === '/')) while (i + 1 < t.length && t[i + 1] !== '\n') i++; // комментарий вне строки — до конца строки (stripComments lang-core)
  }
  return q !== '';
};

/** Хвост стрима, который рисуется: без оборванного escape, оборванного оператора и незавершённого переопределения (ghostPlan разбирает тот же текст). */
export function streamText(text: string): string {
  // Оборванный escape (`\`, `\u00e`) ломает JSON.parse строки в токенизаторе lang-core, и вся строка уходит сырой: ключи
  // Markdown-блоков пропадают (AC-4).
  text = cutEscape(text);
  // Оборванный бинарный оператор после операнда (одиночный `/` — начало `//`): выражение не завершено, но root перестаёт быть вызовом (AC-4).
  // Режем только оператор, пробелы остаются: иначе потоковый парсер lang-core сбрасывается на каждом кадре.
  const op = /(?<=[\w)\]"])[ \t]*[-+*/%?&|.<>=!:]+[ \t]*$/.exec(text);
  if (op) {
    const cut = op.index + /^[ \t]*/.exec(op[0])![0].length;
    if (!inString(text.slice(0, cut))) text = text.slice(0, cut);
  }
  // Незавершённое переопределение уже определённого имени держит прежнее определение: последнее побеждает, только когда допишется.
  // ponytail: statement продолжается только `?`/`:` на следующей строке (как split lang-core); кончившийся на `)`/`]`/`}`/`"` перед `?` на новой строке не ждём; `#`-комментарии, одинарные кавычки и строки `//` между строками продолжения не учитываются; окно 50 строк ограничивает только цепочки без скобок (скобочные statement lang-core держит сам); upgrade — границы из split(tokenize)
  const h = heldFrom(text);
  return h < 0 ? text : text.slice(0, h);
}

export function createRuntime({ spec, tools, functions, onAction, restore: restore0 }: RuntimeOptions): Runtime {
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
  let restore = restore0;
  let last: ReturnType<typeof rt.render> | null = null;
  return {
    draw(text, streaming) {
      if (streaming) text = streamText(text);
      rt.render(text, streaming);
      if (mounted) rt.commit();
      else {
        mounted = true;
        rt.mount();
        if (restore) { const { store } = rt.render(text, streaming).view; for (const [k, v] of Object.entries(restore)) store.set(k, v); }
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
    setState(values) {
      if (!last) { restore = { ...restore, ...values }; return; }
      for (const [k, v] of Object.entries(values)) last.view.store.set(k, v);
    },
    snapshot: () => ({ ...last?.view.store.getSnapshot() }),
    // ponytail: снимок store целиком, фильтр по `$`; ключи форм (без `$`) не отдаём.
    state: () => Object.fromEntries(Object.entries(last?.view.store.getSnapshot() ?? {}).filter(([k]) => k.startsWith('$'))),
    subscribe: (cb) => rt.subscribe(cb),
    // После dispose рантайм одноразовый: unmount снимает подписки и менеджер запросов, draw больше не звать.
    dispose: () => rt.unmount(),
  };
}

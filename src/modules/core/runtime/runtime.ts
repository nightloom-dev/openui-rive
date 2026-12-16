// Thin host loop over the lang-core renderer runtime: render -> mount/commit -> render.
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
  /** Store snapshot from a previous runtime (on library change): applied after mount. */
  restore?: Record<string, unknown>;
}

export interface Runtime {
  draw(text: string, streaming: boolean): { root: El | null; view: RendererView };
  parseResult(): ParseResult | null;
  errors(): CoreError[];
  state(): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
  /** Writes values into the store as user input; deferred until the first draw if called earlier. */
  setState(values: Record<string, unknown>): void;
  subscribe(cb: () => void): () => void;
  dispose(): void;
}

const isHex = (c: string | undefined) => c !== undefined && /[0-9a-fA-F]/.test(c);
const ASSIGN = /^\s*([$\w]+)\s*=(?!=)/;

/** Strip an incomplete trailing escape: odd run of `\` at the end (optionally followed by `u` and up to 3 hex digits) starts an unfinished escape. Linear time unlike `/(\\+)(u[0-9a-fA-F]{0,3})?$/`. */
function cutEscape(text: string): string {
  let j = text.length, h = 0;
  while (h < 3 && isHex(text[j - 1])) { j--; h++; }
  const e = text[j - 1] === 'u' ? j - 1 : h ? -1 : text.length; // end of backslash run; hex without `u` is not an escape
  if (e < 0) return text;
  let k = e;
  while (k > 0 && text[k - 1] === '\\') k--;
  return (e - k) % 2 ? text.slice(0, e - 1) : text;
}

/**
 * Start index of an unfinished redefinition: last `name =` (within the last 50 lines) whose name was already defined earlier,
 * while the statement is still incomplete. Statement termination matches lang-core's splitter: newline at zero bracket depth
 * with no open `?`, unless the next line starts with `?`. A trailing newline is resolved by the following character, except
 * statements without `?` ending in `)`, `]`, `}`, or a quote (which do not wait for `?`).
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
  const prev = new RegExp(`(^|\\n)[ \\t]*${name.replace(/\$/g, '\\$')}[ \\t]*=(?!=)`).exec(text); // earliest declaration of name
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
  return s; // no trailing newline yet: statement is still streaming
}

/** Whether the end of `text` lies inside an open string literal (skipping `#` and `//` comments), handling `"`/`'` and `\` escapes. */
const inString = (t: string): boolean => {
  let q = '';
  for (let i = 0; i < t.length; i++) {
    if (q) { if (t[i] === '\\') i++; else if (t[i] === q) q = ''; } else if (t[i] === '"' || t[i] === "'") q = t[i]!;
    else if (t[i] === '#' || (t[i] === '/' && t[i + 1] === '/')) while (i + 1 < t.length && t[i + 1] !== '\n') i++; // comment outside string runs to EOL (matches lang-core stripComments)
  }
  return q !== '';
};

/**
 * Start index of an unfinished element in the innermost array literal when that element is an expression (contains an operator
 * or `@` call outside strings), otherwise -1. Partial expressions evaluate to wrong numbers (`@Round(100 * (1 + $growth` -> 4100
 * instead of 137), causing chart points to jump and axes to rescale. Strings, numbers, references, and component calls
 * (`Button(…`, `$f ? Card(…`) keep streaming normally so ternary components do not flicker.
 * `[` after an identifier, `)`, `]`, or quote is indexing, not an array literal.
 */
function heldElement(text: string): number {
  const open: { arr: boolean; seg: number }[] = [];
  let prev = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"' || c === "'") { for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++; prev = c; continue; }
    if (c === '#' || (c === '/' && text[i + 1] === '/')) { while (i + 1 < text.length && text[i + 1] !== '\n') i++; continue; }
    if (c === '[') open.push({ arr: !/[\w$)\]"']/.test(prev), seg: i + 1 });
    else if (c === '(' || c === '{') open.push({ arr: false, seg: i + 1 });
    else if (c === ')' || c === ']' || c === '}') open.pop();
    else if (c === ',' && open.length) open[open.length - 1]!.seg = i + 1;
    if (c.trim()) prev = c;
  }
  for (let k = open.length - 1; k >= 0; k--) {
    if (!open[k]!.arr) continue;
    const seg = text.slice(open[k]!.seg).replace(/"(?:[^"\\]|\\.)*("|$)|'(?:[^'\\]|\\.)*('|$)/g, '');
    return !/(?<![@\w])[A-Z]\w*\s*\(/.test(seg) && /[-+*/%?<>=!&|@]/.test(seg) ? open[k]!.seg : -1;
  }
  return -1;
}

/** Sanitized streaming prefix ready to render: trims incomplete escapes, trailing operators, partial array expressions, and unfinished redefinitions (shared with ghostPlan). */
export function streamText(text: string): string {
  // Incomplete escapes (`\`, `\u00e`) break JSON.parse inside lang-core's tokenizer, making the whole string stay raw
  // and causing Markdown block keys to disappear transiently.
  text = cutEscape(text);
  // Trailing binary operator after an operand (e.g. a lone `/` starting `//`): incomplete expression breaks root parsing.
  // Trim only the operator and keep spaces so lang-core's incremental parser does not reset every frame.
  const op = /(?<=[\w)\]"])[ \t]*[-+*/%?&|.<>=!:]+[ \t]*$/.exec(text);
  if (op) {
    const cut = op.index + /^[ \t]*/.exec(op[0])![0].length;
    if (!inString(text.slice(0, cut))) text = text.slice(0, cut);
  }
  // Incomplete expression element inside an array waits for `,` or `]` so its partial prefix does not produce bogus values.
  const el = heldElement(text);
  if (el >= 0) text = text.slice(0, el);
  // Hold an unfinished redefinition of an already-defined name so the earlier definition stays visible until complete.
  // Continuation only tracks `?`/`:` on the next line (matching lang-core); a line ending in `)`/`]`/`}`/`"` does not wait for `?`;
  // `#` comments, single quotes, and `//` between continuation lines are not handled; the 50-line lookback only bounds unbracketed chains.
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
      // Do not expose raw internal lang-core fields (source, component, path, hint)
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
      rt.commit(); // onError only fires during commit; without it errors() lags by one draw
      // lang-core ElementNode is structurally compatible with El
      return { root: last.tree.root as El | null, view: last.view };
    },
    parseResult: () => rt.getParseResult(),
    // Latest list from callbacks.onError (parse, runtime, and query errors); clears to `[]` once resolved.
    // Query errors appear after redraw triggered via subscribe.
    errors: () => errors,
    setState(values) {
      if (!last) { restore = { ...restore, ...values }; return; }
      for (const [k, v] of Object.entries(values)) last.view.store.set(k, v);
    },
    snapshot: () => ({ ...last?.view.store.getSnapshot() }),
    // Filter the store snapshot to `$` variables only; omit internal form keys (without `$`).
    state: () => Object.fromEntries(Object.entries(last?.view.store.getSnapshot() ?? {}).filter(([k]) => k.startsWith('$'))),
    subscribe: (cb) => rt.subscribe(cb),
    // One-shot disposal: unmount clears subscriptions and query manager; do not call draw afterwards.
    dispose: () => rt.unmount(),
  };
}

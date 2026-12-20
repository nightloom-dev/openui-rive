// Блоки сообщения `]]>openui:content / context / end` (prompt.md §7): чистые parse/serialize без DOM и Core.
export interface OpenUiMessage {
  /** Программа (или проза с программами) — тело последнего `content`. */
  content: string;
  /** Атрибуты маркера `content` (`library=id@version` и прочие), порядок сохранён. */
  attrs: [string, string][];
  /** JSON блока `context` после последнего `content`; нет блока — `undefined`. */
  context?: unknown;
  /** Строка `end` была: стрим дошёл до конца. */
  ended: boolean;
}
export type ParseResult = { ok: true; message: OpenUiMessage } | { ok: false; error: string };

const MARKER = /^\]\]>openui:([a-z]+)(?:\?(.*))?$/;
const MID_CONTENT = /\]\]>openui:content(?=\?|$)/;

interface Section { kind: string; attrs: string; body: string[] }

/** Разбор сообщения (§7.3). Битый JSON в `context` — `{ ok: false }`, не исключение. */
export function parseMessage(text: string): ParseResult {
  const lines: string[] = [];
  for (let line of text.split(/\r?\n/)) {
    // `content` посреди строки начинает новую строку (регенерация дописывается к оборванному тексту)
    for (let m = MID_CONTENT.exec(line); m && m.index > 0; m = MID_CONTENT.exec(line)) {
      lines.push(line.slice(0, m.index));
      line = line.slice(m.index);
    }
    lines.push(line);
  }
  const preface: string[] = [];
  const sections: Section[] = [];
  let cur: Section | undefined;
  let last: Section | undefined; // последняя content/context: текст после `end` остаётся у неё
  for (const line of lines) {
    const m = MARKER.exec(line);
    if (m) {
      const s = { kind: m[1]!, attrs: m[2] ?? '', body: [] };
      sections.push(s);
      if (s.kind === 'end') { cur = undefined; } else { cur = s; if (s.kind === 'content' || s.kind === 'context') last = s; }
    } else ((cur ?? last)?.body ?? preface).push(line);
  }
  const ci = sections.map((s) => s.kind).lastIndexOf('content');
  const content = ci < 0 ? undefined : sections[ci]!;
  const rest = sections.slice(ci + 1);
  const ctx = rest.filter((s) => s.kind === 'context').pop();
  let context: unknown;
  if (ctx) {
    try { context = JSON.parse(ctx.body.join('\n')); } catch (e) {
      return { ok: false, error: `context: ${(e as Error).message}` };
    }
  }
  return { ok: true, message: {
    content: content ? content.body.join('\n') : preface.join('\n'),
    attrs: content ? [...new URLSearchParams(content.attrs)] : [],
    ...(ctx ? { context } : {}),
    ended: rest.some((s) => s.kind === 'end'),
  } };
}

/** Запись сообщения (§7.4): `content`, при наличии — `context`, при `ended` — `end`. */
export function serializeMessage(m: OpenUiMessage): string {
  const q = new URLSearchParams(m.attrs).toString();
  const out = [`]]>openui:content${q ? `?${q}` : ''}`, m.content];
  if ('context' in m && m.context !== undefined) out.push(']]>openui:context', JSON.stringify(m.context));
  if (m.ended) out.push(']]>openui:end');
  return out.join('\n');
}

/** Контекст хода ассистента: `{ formState }` — снимок `Core.state()`. */
export const contextOfState = (state: Record<string, unknown>): { formState: Record<string, unknown> } => ({ formState: state });

/** `formState` из контекста сообщения; нет или не объект — `{}`. */
export function stateOfContext(context: unknown): Record<string, unknown> {
  const f = (context as { formState?: unknown } | null | undefined)?.formState;
  return f && typeof f === 'object' && !Array.isArray(f) ? { ...(f as Record<string, unknown>) } : {};
}

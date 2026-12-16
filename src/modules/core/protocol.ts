// OpenUI message blocks (`]]>openui:content / context / end`): pure parse/serialize without DOM or Core.
export interface OpenUiMessage {
  /** Program (or prose with programs) — body of the last `content` block. */
  content: string;
  /** Attributes from the `content` marker (`library=id@version`, etc.), order preserved. */
  attrs: [string, string][];
  /** JSON from the `context` block after the last `content`; `undefined` if absent. */
  context?: unknown;
  /** Whether an `end` marker was present (stream reached completion). */
  ended: boolean;
}
export type ParseResult = { ok: true; message: OpenUiMessage } | { ok: false; error: string };

const MARKER = /^\]\]>openui:([a-z]+)(?:\?(.*))?$/;
const MID_CONTENT = /\]\]>openui:content(?=\?|$)/;

interface Section { kind: string; attrs: string; body: string[] }

/** Parse an OpenUI message. Malformed JSON in `context` returns `{ ok: false }` instead of throwing. */
export function parseMessage(text: string): ParseResult {
  const lines: string[] = [];
  for (let line of text.split(/\r?\n/)) {
    // A mid-line `content` marker starts a new line (regeneration appended onto truncated text)
    for (let m = MID_CONTENT.exec(line); m && m.index > 0; m = MID_CONTENT.exec(line)) {
      lines.push(line.slice(0, m.index));
      line = line.slice(m.index);
    }
    lines.push(line);
  }
  const preface: string[] = [];
  const sections: Section[] = [];
  let cur: Section | undefined;
  let last: Section | undefined; // last content/context section: text after `end` stays attached to it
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

/** Serialize an OpenUI message: `content`, optional `context`, and `end` when `ended` is true. */
export function serializeMessage(m: OpenUiMessage): string {
  const q = new URLSearchParams(m.attrs).toString();
  const out = [`]]>openui:content${q ? `?${q}` : ''}`, m.content];
  if ('context' in m && m.context !== undefined) out.push(']]>openui:context', JSON.stringify(m.context));
  if (m.ended) out.push(']]>openui:end');
  return out.join('\n');
}

/** Build assistant turn context: `{ formState }` snapshot from `Core.state()`. */
export const contextOfState = (state: Record<string, unknown>): { formState: Record<string, unknown> } => ({ formState: state });

/** Extract `formState` from message context; returns `{}` if missing or not a plain object. */
export function stateOfContext(context: unknown): Record<string, unknown> {
  const f = (context as { formState?: unknown } | null | undefined)?.formState;
  return f && typeof f === 'object' && !Array.isArray(f) ? { ...(f as Record<string, unknown>) } : {};
}

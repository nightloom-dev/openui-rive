import { lexer, type Token, type Tokens } from 'marked';
import type { ComponentFn, Ctx, VNode } from '../types';
import { column, divider, look, str, textLeaf } from './render';

const SIZE: Record<string, string> = { small: 'caption', default: 'body', large: 'h3', 'small-heavy': 'label', 'large-heavy': 'h3' };
type Tok = Tokens.Generic;

interface Run { t: string; k: 'plain' | 'strong' | 'code' | 'link'; href?: string }
const SAFE = /^(https?:|mailto:)/i; // disallow javascript:, data:, etc. — keep unsafe links as plain text

/** Inline tokens -> styled runs. Italic renders as plain text (kits have no italic Text style); nested formatting keeps the strongest style. */
function walk(tokens: Token[] | undefined, fallback: string, k: Run['k'] = 'plain', href?: string): Run[] {
  if (!tokens) return [{ t: fallback, k, href }];
  return tokens.flatMap((x): Run[] => {
    const t = x as Tok;
    if (t.type === 'codespan') return [{ t: t.text, k: 'code' }];
    if (t.type === 'strong') return walk(t.tokens, t.text, k === 'plain' ? 'strong' : k, href);
    if (t.type === 'link' && SAFE.test(t.href)) return walk(t.tokens, t.text, 'link', t.href);
    return walk(t.tokens, t.text ?? t.raw, k, href);
  });
}
const runs = (tokens: Token[] | undefined, fallback: string, prefix = ''): Run[] =>
  [{ t: prefix, k: 'plain' } as Run, ...walk(tokens, fallback)].reduce<Run[]>((a, r) => {
    const p = a[a.length - 1];
    if (p && p.k === r.k && p.href === r.href) p.t += r.t;
    else if (r.t || !a.length) a.push({ ...r });
    return a;
  }, []).filter((r, _, a) => r.t || a.length === 1);
const plain = (rs: Run[]) => rs.every((r) => r.k === 'plain');
const join = (rs: Run[]) => rs.map((r) => r.t).join('');

/**
 * Streaming tail healer: auto-closes unclosed `*`/`**`/`***`, `` ` ``, and `)` on the last line so inline runs
 * do not flicker as raw Markdown or disappear mid-stream (operates on the final line only).
 */
function heal(md: string): string {
  const i = md.lastIndexOf('\n') + 1, ws = /\s*$/.exec(md)![0], line = md.slice(i, md.length - ws.length);
  if ((md.match(/```/g) ?? []).length % 2) return md; // inside an unclosed fenced code block
  const LI = /^\s*(?:[-*+]|\d+\.)\s+/, head = LI.exec(line)?.[0] ?? '';
  // Incomplete list marker right after a list item: "2" lazily continues the previous item and "2." isn't an item yet — hold it.
  if (/^\s*(?:[-*+]|\d{1,9}[.)]?)\s*$/.test(line) && LI.test(md.slice(0, i).split('\n').slice(-2)[0] ?? '')) return md.slice(0, i);
  let s = line.slice(head.length).replace(head ? /(?<=^|\S\s+)(?:\*+|_+|`+)$/ : /(?<=\S\s+)(?:\*+|_+|`+)$/, ''); // hide lone trailing opening delimiter (also right after list marker)
  // Bare GFM autolink at EOL: marked splits trailing punctuation into a separate run that disappears on the next char.
  s = s.replace(/((?:https?:\/\/|www\.)[^\s<]*?)[.,:;!?)]+$/, '$1');
  const tail = /\[[^\]]*(?:\](?:\([^)]*)?)?$/.exec(s); // incomplete link: hide label until URL starts so its node doesn't vanish when switching to a link run
  if (tail) s = /^\[[^\]]*\]\((?:https?:\/\/|mailto:)\S/.test(tail[0]) ? s + ')' : s.slice(0, tail.index);
  if ((s.match(/`/g) ?? []).length % 2) s += '`'; // close code spans first so delimiters inside code are ignored and `**` closes outside
  s = s.replace(/[*_]+$/, ''); // strip partial closing marker (e.g. "**a*") before recomputing stack
  const stack: string[] = []; // only treat `_` on word boundaries so snake_case stays intact
  for (const m of s.replace(/`[^`]*`/g, '').match(/\*+|(?<!\w)_+(?=\w)|(?<=\w)_+(?!\w)/g) ?? []) {
    let r = m; // "***" closes both "*" and "**": pop matching open delimiters while length suffices
    while (r && stack.length && stack[stack.length - 1]![0] === r[0] && stack[stack.length - 1]!.length <= r.length) r = r.slice(stack.pop()!.length);
    if (r) stack.push(r);
  }
  if (stack.length) s = s.trimEnd() + stack.reverse().join(''); // trailing space would prevent `**` from closing emphasis
  return md.slice(0, i) + head + s + ws;
}

/**
 * Styled run lines -> VNode. Plain text emits a single Text leaf; inline-formatted text emits a `flow` node that Core
 * word-wraps across runs. The first run keeps the block key and subsequent runs use `s1…` (always Text primitive).
 * Links become clickable buttons triggering OpenUrl; list lines join into one flow via `\n`.
 */
function rich(id: string, style: string, lines: Run[][], ctx: Ctx): VNode {
  if (lines.every(plain)) return textLeaf(id, style, lines.map(join).join('\n'));
  const rs = lines.flatMap((l, i) => l.map((r, j) => (i < lines.length - 1 && j === l.length - 1 ? { ...r, t: `${r.t}\n` } : r)));
  return {
    id,
    flow: rs.map((r, i): VNode => {
      const leaf = textLeaf(i ? `s${i}` : '', r.k === 'code' ? 'code' : r.k === 'strong' && !/^h/.test(style) ? 'label' : style, r.t);
      if (r.k !== 'link') return leaf;
      const click = ctx.openUrl?.(r.href!);
      return { ...leaf, props: { ...leaf.props, tone: 'accent' }, ...(click && { role: 'button' as const, label: r.t.trim(), on: { click } }) };
    }),
  };
}

/** Bullet list lines ("• …") as styled runs, indented per nesting depth. */
function listLines(list: Tokens.List, depth: number): Run[][] {
  return list.items.flatMap((it) => [
    runs(it.tokens.filter((t) => t.type !== 'list'), it.text, `${'  '.repeat(depth)}• `),
    ...it.tokens.flatMap((t) => (t.type === 'list' ? listLines(t as Tokens.List, depth + 1) : [])),
  ]);
}

/**
 * Markdown -> sequentially keyed block VNodes. Block keys must never flip primitive while streaming
 * (paragraphs, headings, lists, and code all emit Text leaves). While streaming, omit ambiguous trailing blocks
 * that could turn into another primitive ("-", "--", "**", "***", empty unordered list item, unterminated hr),
 * while still reserving their sequential id so later blocks don't shift.
 */
function blocks(md: string, para: string, ctx: Ctx): VNode[] {
  const { streaming } = ctx;
  const out: VNode[] = [];
  const tokens = lexer(streaming ? heal(md) : md);
  let n = 0;
  for (const t of tokens) {
    if (t.type === 'space') continue;
    const id = String(n++);
    if (t.type === 'heading') out.push(rich(id, `h${Math.min(t.depth, 3)}`, [runs(t.tokens, t.text)], ctx));
    else if (t.type === 'code') out.push(textLeaf(id, 'code', t.text));
    else if (t.type === 'list') {
      const lines = listLines(t as Tokens.List, 0);
      // Keep an empty "1." item rendered because the preceding "1" paragraph already claimed this key.
      if (!(streaming && !(t as Tokens.List).ordered && /^[•\s]*$/.test(lines.map(join).join('\n')))) out.push(rich(id, para, lines, ctx));
    } else if (t.type === 'hr') {
      if (!(streaming && t === tokens[tokens.length - 1] && !t.raw.endsWith('\n'))) {
        out.push(divider(id));
      }
    }
    // Tables and other block types render as raw text blocks.
    else {
      const rs = runs((t as Tok).tokens, (t as Tok).text ?? t.raw);
      if (!rs.length) rs.push({ t: '', k: 'plain' });
      rs[0]!.t = rs[0]!.t.trimStart();
      rs[rs.length - 1]!.t = rs[rs.length - 1]!.t.trimEnd();
      if (rs.length > 1 && !rs[rs.length - 1]!.t) rs.pop();
      if (!(streaming && t.type === 'paragraph' && /^[-*_\s]*$/.test(join(rs)))) out.push(rich(id, para, [rs], ctx));
    }
  }
  return out;
}

export const TextContent: ComponentFn = (el, ctx) =>
  column('', blocks(str(el.props.text), look(SIZE, el.props.size) ?? 'body', ctx));

const SURFACE: Record<string, string> = { card: 'card', sunk: 'inset' };

export const MarkDownRenderer: ComponentFn = (el, ctx) => {
  const col = column('', blocks(str(el.props.textMarkdown), 'body', ctx));
  const variant = look(SURFACE, el.props.variant);
  // Empty column id adds no key segment, so `m/0` stays `m/0` if `variant` arrives later in a stream.
  return variant ? { id: '', primitive: 'Surface', props: { variant, tone: 'neutral' }, style: { pad: 2 }, children: [col] } : col;
};

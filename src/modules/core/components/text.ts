import { lexer, type Token, type Tokens } from 'marked';
import type { ComponentFn, Ctx, VNode } from '../types';
import { column, divider, look, str, textLeaf } from './render';

const SIZE: Record<string, string> = { small: 'caption', default: 'body', large: 'h3', 'small-heavy': 'label', 'large-heavy': 'h3' };
type Tok = Tokens.Generic;

interface Run { t: string; k: 'plain' | 'strong' | 'code' | 'link'; href?: string }
const SAFE = /^(https?:|mailto:)/i; // javascript:, data: и прочее — не ссылка, остаётся текстом

/** Inline-токены → сегменты. Курсив — обычный текст (у Text нет курсива; ponytail: upgrade — стиль в ките); вложенное берёт сильнейшую разметку. */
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
 * Дописывающийся хвост: достраиваем закрывающие `*`/`**`/`***`, `` ` `` и `)` последней строки, чтобы сегменты не мигали сырым текстом
 * и не исчезали (AC-4). ponytail: только последняя строка; разметка через строки — как есть.
 */
function heal(md: string): string {
  const i = md.lastIndexOf('\n') + 1, ws = /\s*$/.exec(md)![0], line = md.slice(i, md.length - ws.length);
  if ((md.match(/```/g) ?? []).length % 2) return md; // внутри незакрытого блока кода
  const LI = /^\s*(?:[-*+]|\d+\.)\s+/, head = LI.exec(line)?.[0] ?? '';
  // недописанный маркер пункта сразу после строки списка: «2» — ленивое продолжение прошлого пункта, «2.» ещё не пункт — не показываем (AC-4)
  if (/^\s*(?:[-*+]|\d{1,9}[.)]?)\s*$/.test(line) && LI.test(md.slice(0, i).split('\n').slice(-2)[0] ?? '')) return md.slice(0, i);
  let s = line.slice(head.length).replace(head ? /(?<=^|\S\s+)(?:\*+|_+|`+)$/ : /(?<=\S\s+)(?:\*+|_+|`+)$/, ''); // одинокий открывающий маркер в конце (после маркера пункта — тоже): не показываем сырым
  // голый URL (GFM-автоссылка) в конце: marked отщепляет хвостовую пунктуацию в свой сегмент, а со следующим символом она уходит в ссылку (AC-4)
  s = s.replace(/((?:https?:\/\/|www\.)[^\s<]*?)[.,:;!?)]+$/, '$1');
  const tail = /\[[^\]]*(?:\](?:\([^)]*)?)?$/.exec(s); // недописанная ссылка: пока адрес не начался, текст скрыт (иначе он перетекает в сегмент ссылки и узел пропадает)
  if (tail) s = /^\[[^\]]*\]\((?:https?:\/\/|mailto:)\S/.test(tail[0]) ? s + ')' : s.slice(0, tail.index);
  if ((s.match(/`/g) ?? []).length % 2) s += '`'; // сначала закрывается код: маркеры внутри него не считаются, а закрывающие `**` идут после него
  s = s.replace(/[*_]+$/, ''); // «**a*» — недописанное закрытие: пересчитаем
  const stack: string[] = []; // `_` — только на границе слова: snake_case не трогаем
  for (const m of s.replace(/`[^`]*`/g, '').match(/\*+|(?<!\w)_+(?=\w)|(?<=\w)_+(?!\w)/g) ?? []) {
    let r = m; // «***» закрывает и `*`, и `**`: снимаем открытые маркеры, пока хватает длины
    while (r && stack.length && stack[stack.length - 1]![0] === r[0] && stack[stack.length - 1]!.length <= r.length) r = r.slice(stack.pop()!.length);
    if (r) stack.push(r);
  }
  if (stack.length) s = s.trimEnd() + stack.reverse().join(''); // после пробела `**` не закрывает жирный
  return md.slice(0, i) + head + s + ws;
}

/**
 * Строки сегментов → узел. Без разметки — один лист Text (как раньше). С разметкой — один узел с `flow`: раскладка Core переносит по словам
 * через сегменты. Первый сегмент держит ключ блока, дальше `s1…`; примитив всегда Text (AC-4). Ссылка — role button и OpenUrl.
 * Строки списка склеены в один flow через `\n`.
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

/** Строки списка «• …» (сегменты); вложенный список — с отступом на уровень. */
function listLines(list: Tokens.List, depth: number): Run[][] {
  return list.items.flatMap((it) => [
    runs(it.tokens.filter((t) => t.type !== 'list'), it.text, `${'  '.repeat(depth)}• `),
    ...it.tokens.flatMap((t) => (t.type === 'list' ? listLines(t as Tokens.List, depth + 1) : [])),
  ]);
}

/**
 * Markdown → блоки, id по порядку. Ключ блока не должен менять примитив, пока стрим дописывает строку
 * (AC-4): абзац, заголовок, список и код — всегда один лист Text. Пока идёт стрим, блок, который дописывание строки
 * превратит в другой примитив или в другой текст («-», «--», «**», «***», пустой пункт списка, hr без \n в конце),
 * не рисуется: id за ним занят, следующие не сдвигаются.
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
      // пустой «1.» остаётся листом: абзац «1» перед ним уже нарисован под этим ключом
      if (!(streaming && !(t as Tokens.List).ordered && /^[•\s]*$/.test(lines.map(join).join('\n')))) out.push(rich(id, para, lines, ctx));
    } else if (t.type === 'hr') {
      if (!(streaming && t === tokens[tokens.length - 1] && !t.raw.endsWith('\n'))) {
        out.push(divider(id));
      }
    }
    // ponytail: таблица и прочее — сырой текст блока; upgrade — Table из примитивов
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
  // пустой id колонки — не даёт сегмента ключа: m/0 остаётся m/0, когда variant приходит позже
  return variant ? { id: '', primitive: 'Surface', props: { variant, tone: 'neutral' }, style: { pad: 2 }, children: [col] } : col;
};

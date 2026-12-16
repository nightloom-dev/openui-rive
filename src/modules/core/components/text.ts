import { lexer, type Token, type Tokens } from 'marked';
import type { ComponentFn, VNode } from '../types';
import { look, str, textLeaf } from './render';

const SIZE: Record<string, string> = { small: 'caption', default: 'body', large: 'h3', 'small-heavy': 'label', 'large-heavy': 'h3' };
type Tok = Tokens.Generic;

// ponytail: inline-разметка (жирный, ссылки, код в строке) теряется — берём плоский текст; upgrade — Text с runs.
const flat = (tokens: Token[] | undefined, fallback: string): string =>
  tokens ? tokens.map((t) => flat((t as Tok).tokens, (t as Tok).text ?? t.raw)).join('') : fallback;

/** Строки списка «• …»; вложенный список — с отступом на уровень. */
function listLines(list: Tokens.List, depth: number): string[] {
  return list.items.flatMap((it) => [
    `${'  '.repeat(depth)}• ${flat(it.tokens.filter((t) => t.type !== 'list'), it.text)}`,
    ...it.tokens.flatMap((t) => (t.type === 'list' ? listLines(t as Tokens.List, depth + 1) : [])),
  ]);
}

/**
 * Markdown → блоки, id по порядку. Ключ блока не должен менять примитив, пока стрим дописывает строку
 * (AC-4): абзац, заголовок, список и код — всегда один лист Text. Пока идёт стрим, блок, который дописывание строки
 * превратит в другой примитив или в другой текст («-», «--», «**», «***», пустой пункт списка, hr без \n в конце),
 * не рисуется: id за ним занят, следующие не сдвигаются.
 */
function blocks(md: string, para: string, streaming: boolean): VNode[] {
  const out: VNode[] = [];
  const tokens = lexer(md);
  let n = 0;
  for (const t of tokens) {
    if (t.type === 'space') continue;
    const id = String(n++);
    if (t.type === 'heading') out.push(textLeaf(id, `h${Math.min(t.depth, 3)}`, flat(t.tokens, t.text)));
    else if (t.type === 'code') out.push(textLeaf(id, 'code', t.text));
    else if (t.type === 'list') {
      const text = listLines(t as Tokens.List, 0).join('\n');
      // пустой «1.» остаётся листом: абзац «1» перед ним уже нарисован под этим ключом
      if (!(streaming && !(t as Tokens.List).ordered && /^[•\s]*$/.test(text))) out.push(textLeaf(id, para, text));
    } else if (t.type === 'hr') {
      if (!(streaming && t === tokens[tokens.length - 1] && !t.raw.endsWith('\n'))) {
        out.push({ id, primitive: 'Divider', props: { tone: 'neutral' }, style: { h: '1px' } });
      }
    }
    // ponytail: таблица и прочее — сырой текст блока; upgrade — Table из примитивов
    else {
      const text = flat((t as Tok).tokens, (t as Tok).text ?? t.raw).trim();
      if (!(streaming && t.type === 'paragraph' && /^[-*_\s]*$/.test(text))) out.push(textLeaf(id, para, text));
    }
  }
  return out;
}

const column = (id: string, children: VNode[]): VNode => ({ id, style: { dir: 'column', gap: 1 }, children });

export const TextContent: ComponentFn = (el, ctx) =>
  column('', blocks(str(el.props.text), look(SIZE, el.props.size) ?? 'body', ctx.streaming));

const SURFACE: Record<string, string> = { card: 'card', sunk: 'inset' };

export const MarkDownRenderer: ComponentFn = (el, ctx) => {
  const col = column('', blocks(str(el.props.textMarkdown), 'body', ctx.streaming));
  const variant = look(SURFACE, el.props.variant);
  // пустой id колонки — не даёт сегмента ключа: m/0 остаётся m/0, когда variant приходит позже
  return variant ? { id: '', primitive: 'Surface', props: { variant, tone: 'neutral' }, style: { pad: 2 }, children: [col] } : col;
};

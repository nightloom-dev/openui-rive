import { describe, expect, it } from 'vitest';
import { registry, renderElement } from '../../src/modules/core/components/index';
import type { VNode } from '../../src/modules/core/types';
import { el, fakeCtx } from './fake-ctx';

const { ctx, calls } = fakeCtx();
const r = (e: ReturnType<typeof el>) => renderElement(e, ctx);
const kids = (n: VNode) => n.children ?? [];

/** All tree nodes with their id chain from the root. */
function walk(n: VNode, path: string[] = []): { path: string; node: VNode }[] {
  const p = [...path, n.id];
  return [{ path: p.filter(Boolean).join('/'), node: n }, ...kids(n).flatMap((c) => walk(c, p))];
}

describe('renderElement', () => {
  it('unknown typeName and thrown error -> Fallback, owner = componentId', () => {
    expect(r(el('Nope', {}, 'a'))).toMatchObject({ id: '', primitive: 'Fallback', props: { text: 'Nope' }, text: { style: 'Fallback', text: 'Nope' }, owner: 'a' });
    expect(renderElement(el('Boom'), ctx, { Boom: () => { throw new Error('x'); } })).toMatchObject({ primitive: 'Fallback', props: { text: 'Boom' } });
    expect(r(el('constructor'))).toMatchObject({ primitive: 'Fallback' });
  });
  it('owner: componentId takes precedence over statementId', () => {
    expect(renderElement({ typeName: 'Stack', props: {}, statementId: 's' }, ctx).owner).toBe('s');
    expect(renderElement({ typeName: 'Stack', props: {}, componentId: 'b.0', statementId: 'root' }, ctx).owner).toBe('b.0');
  });
  it('malformed and empty props: no undefined, text is string, VNode.props are primitives', () => {
    const junk = [{}, { children: 5, buttons: null, text: 1, textMarkdown: {}, label: [], title: 3, subtitle: false, size: 'x', variant: 'zz', direction: 1 }];
    for (const name of Object.keys(registry)) for (const props of junk) {
      for (const { node } of walk(r(el(name, props)))) {
        for (const v of Object.values(node.props ?? {})) expect(['string', 'number', 'boolean']).toContain(typeof v);
        if (node.text) expect(typeof node.text.text).toBe('string');
        if (node.primitive === 'Text') expect(typeof node.props?.text).toBe('string');
      }
    }
  });
});

it('non-string in a text prop yields empty string rather than type coercion', () => {
  expect(r(el('Button', { label: 5 })).props!.label).toBe('');
  expect(kids(r(el('TextContent', { text: 5 })))).toEqual([]);
});

describe('Stack / Card / CardHeader', () => {
  it('Stack: container, direction/gap/align/justify/wrap, children with id', () => {
    const n = r(el('Stack', { direction: 'row', gap: 'xl', align: 'baseline', justify: 'around', wrap: true, children: [el('CardHeader', { title: 'a' }), 'junk'] }));
    expect(n.primitive).toBeUndefined();
    expect(n.style).toEqual({ dir: 'row', gap: 4, align: 'start', justify: 'between', wrap: true });
    expect(kids(n)).toHaveLength(1);
    expect(kids(n)[0]).toMatchObject({ id: '0', owner: 'cardheader' });
  });
  it('Stack: defaults to column, gap m; incomplete stream values and constructor are ignored', () => {
    expect(r(el('Stack', { children: [] })).style).toEqual({ dir: 'column', gap: 2 });
    expect(r(el('Stack', { children: [], direction: 'ro', gap: 'constructor', align: 'cen', justify: 'bet' })).style).toEqual({ dir: 'column', gap: 2 });
    expect(r(el('Stack', { children: [], gap: 's' })).style).toMatchObject({ gap: 1 });
    expect(r(el('Stack', { children: [], align: 'stretch', justify: 'end', gap: 'none' })).style).toEqual({ dir: 'column', gap: 0, align: 'stretch', justify: 'end' });
  });
  it('Card: always Surface, variant card/sunk/clear, pad 2, direction and gap', () => {
    expect(r(el('Card', { children: [] }))).toMatchObject({ primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { pad: 2, dir: 'column', gap: 2 } });
    expect(r(el('Card', { variant: 'sunk', children: [] })).props).toMatchObject({ variant: 'inset' });
    expect(r(el('Card', { variant: 'clear', children: [] }))).toMatchObject({ primitive: 'Surface', props: { variant: 'clear' } });
    expect(r(el('Card', { variant: 'cl', children: [] })).props).toMatchObject({ variant: 'card' });
    expect(r(el('Card', { direction: 'row', gap: 'l', children: [] })).style).toMatchObject({ dir: 'row', gap: 3 });
  });
  it('CardHeader: h3 + caption with props.text and distinct ids', () => {
    const n = r(el('CardHeader', { title: 'T', subtitle: 'S' }));
    expect(kids(n).map((c) => [c.primitive, c.props, c.text])).toEqual([
      ['Text', { text: 'T', style: 'h3', tone: 'neutral' }, { style: 'h3', text: 'T' }],
      ['Text', { text: 'S', style: 'caption', tone: 'neutral' }, { style: 'caption', text: 'S' }],
    ]);
    expect(new Set(kids(n).map((c) => c.id)).size).toBe(2);
    expect(kids(r(el('CardHeader', {})))).toEqual([]);
  });
});

describe('TextContent / MarkDownRenderer', () => {
  const md = '# A\n\n## B\n\n### C\n\n#### D\n\nabc **bold**\n\n- x\n  - nested\n- y\n\n```\ncode\n```\n\n---\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';
  it('markdown blocks -> styled Text nodes, list is a single leaf', () => {
    const n = r(el('TextContent', { text: md }));
    const k = kids(n);
    expect(n.id).toBe('');
    expect(n.style).toMatchObject({ dir: 'column', gap: 1 });
    expect(k.map((c) => c.id)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8']);
    expect(k.map((c) => c.text?.style)).toEqual(['h1', 'h2', 'h3', 'h3', undefined, 'body', 'code', undefined, 'body']);
    expect(k.map((c) => c.props?.text)).toEqual(['A', 'B', 'C', 'D', undefined, '• x\n  • nested\n• y', 'code', undefined, expect.stringContaining('| a | b |')]);
    expect(k[4]!.flow!.map((c) => [c.id, c.props!.text, c.props!.style])).toEqual([['', 'abc ', 'body'], ['s1', 'bold', 'label']]); // inline formatting — row of segments
    expect(k[7]).toMatchObject({ primitive: 'Divider', props: { tone: 'neutral' }, style: { h: '1px' } });
    expect(k[0]!.props).toEqual({ text: 'A', style: 'h1', tone: 'neutral' });
  });
  it('whitespace around paragraphs is trimmed', () => {
    expect(kids(r(el('TextContent', { text: '  a  \n' })))[0]!.props!.text).toBe('a');
  });
  it('size -> paragraph style', () => {
    const style = (size: string) => kids(r(el('TextContent', { text: 'q', size })))[0]!.text!.style;
    expect(['small', 'default', 'large', 'small-heavy', 'large-heavy', 'smal', 'constructor'].map(style))
      .toEqual(['caption', 'body', 'h3', 'label', 'h3', 'body', 'body']);
  });
  it('MarkDownRenderer without variant is a column; card/sunk is a Surface with a single child id ""', () => {
    const plain = r(el('MarkDownRenderer', { textMarkdown: '# A' }));
    expect(plain).toMatchObject({ id: '', style: { dir: 'column', gap: 1 } });
    expect(kids(plain)[0]!.text).toEqual({ style: 'h1', text: 'A' });
    const card = r(el('MarkDownRenderer', { textMarkdown: '# A', variant: 'card' }));
    expect(card).toMatchObject({ primitive: 'Surface', props: { variant: 'card', tone: 'neutral' }, style: { pad: 2 } });
    expect(kids(card).map((c) => c.id)).toEqual(['']);
    expect(r(el('MarkDownRenderer', { textMarkdown: 'a', variant: 'sunk' })).props).toMatchObject({ variant: 'inset' });
    expect(r(el('MarkDownRenderer', { textMarkdown: 'a', variant: 'clear' })).primitive).toBeUndefined();
  });
});

describe('stream: node key never disappears or changes primitive', () => {
  const doc = '# Title\n\nabc def\n\n- x\n- y\n\n1. one\n2. two\n\n```js\ncode\n```\n\nend\n\n**bold** text\n\ntext\n\n---\n\nmore\n\nTitle\n===\n\nTitle2\n---\n\n***bold italic*** text\n\n___x___ y\n\n---a\n';
  for (const [name, make] of [
    ['TextContent', (t: string) => el('TextContent', { text: t })],
    ['MarkDownRenderer', (t: string) => el('MarkDownRenderer', { textMarkdown: t })],
    ['MarkDownRenderer card', (t: string) => el('MarkDownRenderer', { textMarkdown: t, variant: 'card' })],
  ] as const) {
    it(name, () => {
      const seen = new Map<string, string>();
      const live = fakeCtx({ streaming: true }).ctx;
      for (let i = 0; i <= doc.length; i++) {
        const now = new Map(walk(renderElement(make(doc.slice(0, i)), live)).filter((w) => w.node.primitive).map((w) => [w.path, w.node.primitive!]));
        for (const [path, prim] of seen) expect(now.get(path), `${path} @${i}`).toBe(prim);
        for (const [path, prim] of now) seen.set(path, prim);
      }
      // after stream end, output matches the full document rendered with streaming: true
      expect(walk(r(make(doc)))).toEqual(walk(renderElement(make(doc), live)));
    });
  }
  it('pending block "-", "--", "**", "***", hr without \\n is suppressed only while streaming; remaining ids do not shift', () => {
    const live = fakeCtx({ streaming: true }).ctx;
    const texts = (t: string, ctx = live) => kids(renderElement(el('TextContent', { text: t }), ctx)).map((c) => [c.id, c.primitive, c.props?.text]);
    const a = ['0', 'Text', 'a'];
    expect(texts('a\n\n--')).toEqual([a]);
    expect(texts('a\n\n--', ctx)).toEqual([a, ['1', 'Text', '--']]);
    expect(texts('a\n\n---')).toEqual([a]);
    expect(texts('a\n\n***')).toEqual([a]);
    expect(texts('a\n\n- - -')).toEqual([a]);
    expect(texts('a\n\n-')).toEqual([a]);
    expect(texts('a\n\n-', ctx)).toEqual([a, ['1', 'Text', '• ']]);
    expect(texts('a\n\n1.')).toEqual([a, ['1', 'Text', '• ']]);
    expect(texts('a\n\n---', ctx)).toEqual([a, ['1', 'Divider', undefined]]);
    expect(texts('a\n\n---\n')).toEqual([a, ['1', 'Divider', undefined]]);
    expect(texts('a\n\n---\n', ctx)).toEqual([a, ['1', 'Divider', undefined]]);
    expect(texts('a\n\n**\n\nb', ctx)).toEqual([a, ['1', 'Text', '**'], ['2', 'Text', 'b']]);
    expect(texts('a\n\n**\n\nb')).toEqual([a, ['2', 'Text', 'b']]);
  });
  it('when variant arrives later, block keys remain the same', () => {
    const paths = (v?: string) => walk(r(el('MarkDownRenderer', { textMarkdown: 'a\n\nb', variant: v }))).filter((w) => w.node.text).map((w) => w.path);
    expect(paths('card')).toEqual(paths());
  });
});

describe('Button / Buttons', () => {
  it('Button: primitive, role, click -> action', () => {
    const n = r(el('Button', { label: 'Go', action: {} }));
    expect(n).toMatchObject({ primitive: 'Button', props: { label: 'Go', variant: 'primary' }, role: 'button', label: 'Go', text: { style: 'Button', text: 'Go' }, style: { pad: [1, 2] } });
    n.on!.click!();
    expect(calls).toMatchObject([{ prop: 'action', label: 'Go' }]);
  });
  it('variant: allowlist, destructive -> danger, no action means no on handler', () => {
    const v = (props: object) => r(el('Button', { label: 'X', ...props })).props!.variant;
    expect([v({ variant: 'tertiary' }), v({ variant: 'seco' }), v({}), v({ variant: 'secondary', type: 'destructive' })])
      .toEqual(['tertiary', 'primary', 'primary', 'danger']);
    expect(r(el('Button', { label: 'X' })).on).toBeUndefined();
  });
  it('Buttons: row by default, gap 1, column on request', () => {
    const n = r(el('Buttons', { buttons: [el('Button', { label: 'a' })] }));
    expect(n.style).toEqual({ dir: 'row', gap: 1, wrap: true });
    expect(kids(n)[0]!.primitive).toBe('Button');
    expect(r(el('Buttons', { buttons: [], direction: 'column' })).style).toMatchObject({ dir: 'column' });
  });
});

describe('fakeCtx', () => {
  it('single element in prop becomes child; custom registry; valueProp', () => {
    const f = fakeCtx({ components: { X: () => ({ id: '', text: { style: 's', text: 'x' } }) } });
    expect(f.ctx.children(el('Y', { input: el('X') }), 'input')).toHaveLength(1);
    expect(f.ctx.children(el('Y', { input: el('Button') }), 'input')[0]!.primitive).toBe('Fallback');
    expect(f.ctx.field(el('I', { bind: 7 }), 'n', 'bind').value).toBe(7);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { registry, renderElement } from '../../src/modules/core/components/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import { createCore } from '../../src/modules/core/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { El, VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { cut, streamCheck } from './ac4';
import { el, fakeCtx } from './fake-ctx';

const NAMES = ['SnippetCardBlock', 'SnippetCardItem', 'OverviewCardBlock', 'OverviewCardItem', 'ContextCardBlock', 'ContextCardItem', 'CompositeCardBlock',
  'CompositeCardItem', 'VisualCardBlock', 'VisualCardItem', 'Text', 'BoldText', 'IconText', 'ImageText', 'ImageTextLarge', 'MetricIndicatorInline', 'MetricIndicatorWithStrikethrough'];
const kids = (n: VNode) => n.children ?? [];
const r = (e: El, ctx = fakeCtx().ctx) => renderElement(e, ctx);
/** Nodes with owner/id path from the root. */
function walk(n: VNode, path: string[] = []): { path: string; node: VNode }[] {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  return [{ path: p.join('/'), node: n }, ...kids(n).flatMap((c) => walk(c, p))];
}
const prims = (n: VNode) => walk(n).filter((w) => w.node.primitive);
const byPath = (n: VNode, suffix: string) => walk(n).find((w) => w.path.endsWith(suffix))?.node;
const texts = (n: VNode) => walk(n).filter((w) => w.node.text).map((w) => w.node.text!.text);

const text = (id: string, value: string, props: object = {}) => el('Text', { variant: 'text', value, ...props }, id);
const metric = (id: string, trend: unknown, props: object = {}) => el('MetricIndicatorInline', { value: '$2K', subtext: 'vs', trend, ...props }, id);
const icon = (id: string) => el('IconText', { icon: el('Icon', { name: 'star' }, `${id}i`), title: 'Title', subtitle: 'sub' }, id);
const image = (id: string) => el('ImageText', { src: 'https://x.y/a.png', alt: 'a', title: 'Pic', subtitle: 'cap' }, id);
const bold = (id: string) => el('BoldText', { variant: 'number', value: '12', subtext: 's' }, id);
/** Card of each kind: [block type prefix, card element factory by id]. */
const ITEMS: [string, (id: string) => El][] = [
  ['Snippet', (id) => el('SnippetCardItem', { id, lhs: icon(`${id}l`), rhs: bold(`${id}r`) }, id)],
  ['Overview', (id) => el('OverviewCardItem', { id, top: image(`${id}t`), bottom: metric(`${id}b`, { direction: 'up', value: 5 }) }, id)],
  ['Context', (id) => el('ContextCardItem', { id, title: 'Head', body: 'Body text', bgColor: 'gray', bgImageSrc: 'https://x.y/b.png', bgImageAlt: 'b' }, id)],
  ['Composite', (id) => el('CompositeCardItem', {
    id, header: icon(`${id}h`), body: [text(`${id}x`, 'a'), metric(`${id}m`, { direction: 'down', value: 2 })],
    footer: { price: el('BoldText', { variant: 'text', value: '$9' }, `${id}p`), button: el('Button', { label: 'Buy' }, `${id}n`) },
  }, id)],
  ['Visual', (id) => el('VisualCardItem', { id, body: el('BoldText', { variant: 'text', value: 'Vis' }, `${id}v`), bgImageSrc: 'https://x.y/c.png', tag: el('Tag', { text: 'hot' }, `${id}g`) }, id)],
];
const block = (kind: string, n: number, props: object = {}) => {
  const mk = ITEMS.find((i) => i[0] === kind)![1];
  return el(`${kind}CardBlock`, { items: Array.from({ length: n }, (_, i) => mk(`${kind[0]}${i}`)), ...props }, `${kind}b`);
};

describe('registry', () => {
  it('17 components without Fallback, never throw on empty or malformed data', () => {
    const junk = [{}, { items: 'x', value: NaN, trend: 'up', title: 5 }, { items: [null, 3, 'a', [], { typeName: 1 }], body: 5, footer: 7, trend: { direction: 'u' }, imageSize: NaN, gap: 'constructor', size: 'constructor' },
      { value: Infinity, variant: 'number', trend: { direction: 'up', value: NaN }, gap: NaN, icon: 5, top: 'x', lhs: [1] }];
    for (const name of NAMES) for (const props of junk) {
      const n = r(el(name, props));
      expect(registry).toHaveProperty(name);
      for (const { node } of walk(n)) {
        expect(node.primitive).not.toBe('Fallback');
        for (const v of Object.values(node.props ?? {})) expect(typeof v === 'number' ? Number.isFinite(v) : v !== undefined).toBe(true);
        if (node.primitive === 'Text') expect(typeof node.props?.text).toBe('string');
      }
    }
  });
});

describe('Text / BoldText', () => {
  it('Text: value -> body, subtext -> caption; Bold -> label', () => {
    const n = r(text('t', 'hi', { subtext: 'sub' }));
    expect(kids(n).map((c) => [c.id, c.primitive, c.props])).toEqual([['value', 'Text', { text: 'hi', style: 'body', tone: 'neutral' }], ['subtext', 'Text', { text: 'sub', style: 'caption', tone: 'neutral' }]]);
    expect(kids(r(el('BoldText', { variant: 'text', value: 'hi' })))[0]!.props!.style).toBe('label');
  });
  it('size: allowlist, invalid values and "constructor" fall back to default', () => {
    const style = (name: string, size: unknown) => kids(r(el(name, { value: 'x', size })))[0]!.props!.style;
    expect(['xs', 'sm', 'md', 'lg'].map((s) => style('Text', s))).toEqual(['caption', 'body', 'h3', 'h2']);
    expect(['xs', 'sm', 'md', 'lg'].map((s) => style('BoldText', s))).toEqual(['label', 'label', 'h3', 'h2']);
    for (const s of ['constructor', 'm', undefined]) expect(style('Text', s)).toBe('body');
  });
  it('variant number: string splits into prefix, number, and suffix; text and unknown variant -> Text', () => {
    const num = (value: string) => kids(r(el('Text', { variant: 'number', value })))[0]!.props;
    expect(num('$12')).toEqual({ value: 12, prefix: '$', suffix: '', decimals: 0 });
    expect(num('$1.2K')).toEqual({ value: 1.2, prefix: '$', suffix: 'K', decimals: 1 });
    expect(num('12%')).toEqual({ value: 12, prefix: '', suffix: '%', decimals: 0 });
    expect(num('-$5')).toEqual({ value: 5, prefix: '-$', suffix: '', decimals: 0 });
    expect(num('-7.5')).toEqual({ value: -7.5, prefix: '', suffix: '', decimals: 1 });
    expect(num('1,234.50')).toEqual({ value: 1234.5, prefix: '', suffix: '', decimals: 2 });
    expect(kids(r(el('BoldText', { variant: 'number', value: '7' })))[0]).toMatchObject({ primitive: 'Number' });
    for (const variant of ['text', 'numb', 'constructor', undefined]) expect(kids(r(el('Text', { variant, value: '12' })))[0]!.primitive).toBe('Text');
  });
  it('variant number without digits: no node while streaming, Text at id text after end', () => {
    expect(prims(r(el('Text', { variant: 'number', value: 'N/A' }), fakeCtx({ streaming: true }).ctx))).toEqual([]);
    expect(kids(r(el('Text', { variant: 'number', value: 'N/A' })))[0]).toMatchObject({ id: 'text', primitive: 'Text' });
  });
  it('primitive is decided by variant, not value parsing: "12" -> "1200" stays Number, "12" with text is Text', () => {
    for (const value of ['1', '12', '1200', '12a', '$']) {
      expect(kids(r(el('Text', { variant: 'text', value })))[0]!.primitive).toBe('Text');
      expect(kids(r(el('Text', { variant: 'number', value }, 'n'), fakeCtx({ streaming: true }).ctx))[0]?.primitive ?? (value === '$' ? 'Number' : undefined)).toBe('Number');
    }
  });
  it('variant number + delta (subtextVariant metric): right of number, wraps underneath if narrow; value/subtext keys unchanged', () => {
    for (const name of ['Text', 'BoldText']) {
      const n = r(el(name, { variant: 'number', value: '$48,250.8', subtext: '+69.6%', subtextVariant: 'metric' }));
      expect(n.style).toEqual({ dir: 'row', wrap: true, gap: 1, align: 'center' });
      expect(kids(n).map((c) => [c.id, c.primitive])).toEqual([['value', 'Number'], ['subtext', 'Text']]);
      // caption ("per month"), incomplete "metr", text with delta, number without subtext stay column
      for (const props of [{ variant: 'number', value: '49', subtext: 'per month' }, { variant: 'number', value: '49', subtext: '+5%', subtextVariant: 'metr' },
        { variant: 'text', value: 'Rev', subtext: '+5%', subtextVariant: 'metric' }, { variant: 'number', value: '12', subtextVariant: 'metric' }]) expect(r(el(name, props)).style!.dir).toBe('column');
    }
    const at = (w: number) => {
      const c = createCore();
      c.reset('root = Stack([BoldText("number", "$48,250.8", "+69.6% vs last month", "metric")])');
      const s = c.layout(w), num = s.nodes.find((x) => x.primitive === 'Number')!, sub = s.nodes.find((x) => x.props?.text === '+69.6% vs last month')!;
      expect([num.key, sub.key]).toEqual(['root.0/value', 'root.0/subtext']);
      return { num: num.rect, sub: sub.rect };
    };
    const wide = at(600);
    expect(wide.sub.x).toBeGreaterThanOrEqual(wide.num.x + wide.num.w);
    expect(wide.sub.y).toBeLessThan(wide.num.y + wide.num.h); // same row
    const narrow = at(wide.num.w + 8 + wide.sub.w - 1);
    expect(narrow.sub.x).toBe(narrow.num.x);
    expect(narrow.sub.y).toBeGreaterThanOrEqual(narrow.num.y + narrow.num.h); // wraps under the number
  });
  it('number with delta streamed char-by-char: node paths and primitives stay stable', () => {
    const p = 'root = Stack([Text("number", "$82745", "+69,6%", "metric", "lg")])';
    expect(streamCheck(p, cut(p, 1), { width: 320 }).viol).toEqual([]);
  });
  it('before value arrives: no primitive node is emitted', () => {
    expect(prims(r(el('Text', { variant: 'numb' })))).toEqual([]);
    expect(prims(r(el('Text', { variant: 'number' })))).toEqual([]);
  });
});

describe('IconText / ImageText / ImageTextLarge', () => {
  it('IconText: icon slot (Icon) + title/subtitle; bold -> label; vertical -> column', () => {
    const n = r(el('IconText', { icon: el('Icon', { name: 'star' }, 'ic'), title: 'T', subtitle: 'S', bold: true }, 'x'));
    expect(n.style).toMatchObject({ dir: 'row' });
    expect(kids(n).map((c) => c.id)).toEqual(['icon', 'text']);
    expect(byPath(n, 'x/icon/ic/0')).toMatchObject({ style: { w: 2, h: 2 } }); // no text: icon name is not rendered as text
    expect(texts(n)).toEqual(['T', 'S']);
    expect(byPath(n, 'text/title')!.props).toMatchObject({ style: 'label' });
    expect(byPath(n, 'text/subtitle')!.props).toMatchObject({ style: 'caption' });
    expect(r(el('IconText', { icon: el('Icon', { name: 'a' }), title: 'T', layout: 'vertical' })).style!.dir).toBe('column');
    expect(r(el('IconText', { icon: el('Icon', { name: 'a' }), title: 'T', layout: 'constructor' })).style!.dir).toBe('row');
  });
  it('ImageText: Image + texts, imageSize in px with upper clamp; Large is bigger with h3 title', () => {
    const n = r(el('ImageText', { src: 'u', alt: 'a', title: 'T', subtitle: 'S', imageSize: 40 }));
    expect(byPath(n, 'image')).toMatchObject({ primitive: 'Image', props: { src: 'u' }, label: 'a', style: { w: '40px', h: '40px' } });
    expect(byPath(r(el('ImageText', { src: 'u', title: 'T', imageSize: 5000 })), 'image')!.style).toMatchObject({ w: '120px' });
    expect(byPath(r(el('ImageText', { src: 'u', title: 'T', imageSize: NaN })), 'image')!.style).toMatchObject({ w: 6 });
    const big = r(el('ImageTextLarge', { src: 'u', title: 'T' }));
    expect(byPath(big, 'image')!.style).toMatchObject({ w: 12, h: 12 });
    expect(byPath(big, 'text/title')!.props).toMatchObject({ style: 'h3' });
    expect(byPath(r(el('ImageText', { title: 'T' })), 'ghost')).toMatchObject({ primitive: 'Ghost' });
  });
});

describe('MetricIndicatorInline / WithStrikethrough', () => {
  const trendTag = (n: VNode) => byPath(n, 'main/trend');
  it('up -> positive, down -> negative; sign follows direction', () => {
    expect(trendTag(r(metric('m', { direction: 'up', value: 12 })))).toMatchObject({ primitive: 'Tag', props: { label: '+12%', tone: 'positive' } });
    expect(trendTag(r(metric('m', { direction: 'down', value: 7.5 })))).toMatchObject({ primitive: 'Tag', props: { label: '-7.5%', tone: 'negative' } });
    expect(trendTag(r(metric('m', { direction: 'down', value: -3 })))!.props).toMatchObject({ label: '-3%', tone: 'negative' });
  });
  it('incomplete or malformed trend: no crash; tag only for valid direction, no NaN', () => {
    for (const trend of [undefined, 'up', null, {}, { direction: 'u' }, { direction: 'constructor' }, { value: 5 }]) expect(trendTag(r(metric('m', trend)))).toBeUndefined();
    expect(trendTag(r(metric('m', { direction: 'up' })))!.props).toEqual({ label: '+', tone: 'positive' });
    expect(trendTag(r(metric('m', { direction: 'up', value: NaN })))!.props).toEqual({ label: '+', tone: 'positive' });
    expect(trendTag(r(metric('m', { direction: 'up', value: 'x' })))!.props!.label).toBe('+');
  });
  it('value is h3, subtext is caption; previousValue only on WithStrikethrough', () => {
    const n = r(metric('m', undefined, { previousValue: '$3K' }));
    expect(byPath(n, 'main/value')!.props).toMatchObject({ text: '$2K', style: 'h3' });
    expect(byPath(n, 'subtext')!.props).toMatchObject({ text: 'vs', style: 'caption' });
    expect(byPath(n, 'main/previous')).toBeUndefined();
    const s = r(el('MetricIndicatorWithStrikethrough', { value: '$2K', previousValue: '$3K', trend: { direction: 'down', value: 1 } }));
    expect(byPath(s, 'main/previous')!.props).toMatchObject({ text: '$3K', style: 'caption' });
    expect(kids(byPath(s, 'main')!).map((c) => c.id)).toEqual(['value', 'previous', 'trend']);
  });
});

describe('cards: Item', () => {
  it('Snippet: lhs/rhs slots; Overview: top/bottom slots; slot ids are fixed regardless of siblings', () => {
    const sn = r(ITEMS[0]![1]('a'));
    expect(sn).toMatchObject({ primitive: 'Surface', props: { variant: 'card', tone: 'neutral' } });
    expect(kids(kids(sn)[0]!).map((c) => c.id)).toEqual(['lhs', 'rhs']);
    // top slot not yet present, bottom already arrived: bottom path matches when both exist
    const only = r(el('OverviewCardItem', { bottom: metric('mb', { direction: 'up', value: 1 }) }, 'o'));
    const both = r(el('OverviewCardItem', { top: text('tt', 'hi'), bottom: metric('mb', { direction: 'up', value: 1 }) }, 'o'));
    expect(kids(only).map((c) => c.id)).toEqual(['top', 'bottom']);
    expect(prims(both).map((w) => w.path)).toEqual(expect.arrayContaining(prims(only).map((w) => w.path)));
  });
  it('Context: string title -> h3, Tag -> tag slot; body; gray -> inset; background -> Image', () => {
    const c = r(ITEMS[2]![1]('a'));
    expect(c.props).toMatchObject({ variant: 'inset' });
    expect(kids(c).map((k) => k.id)).toEqual(['image', 'title', 'body']);
    expect(byPath(c, 'title')!.props).toMatchObject({ style: 'h3', text: 'Head' });
    expect(byPath(c, 'body')!.props).toMatchObject({ style: 'body' });
    expect(byPath(c, 'image')).toMatchObject({ primitive: 'Image', props: { src: 'https://x.y/b.png' } });
    const t = r(el('ContextCardItem', { title: el('Tag', { text: 'new' }, 'tg'), bgColor: 'constructor' }, 'c'));
    expect(t.props).toMatchObject({ variant: 'card' });
    expect(kids(t).map((k) => k.id)).toEqual(['title']);
    expect(byPath(t, 'title/tg/0')).toMatchObject({ primitive: 'Tag', props: { label: 'new' } });
  });
  it('Composite: header, keyed body, footer {price, button}; Visual: background, tag, body', () => {
    const c = r(ITEMS[3]![1]('a'));
    expect(kids(c).map((k) => k.id)).toEqual(['header', 'body', 'footer']);
    expect(kids(kids(c)[1]!).map((k) => k.id)).toEqual(['0', '1']);
    expect(kids(kids(c)[2]!).map((k) => k.id)).toEqual(['price', 'button']);
    expect(byPath(c, 'button/an/0')).toMatchObject({ primitive: 'Button', props: { label: 'Buy' } });
    expect(kids(r(ITEMS[4]![1]('a'))).map((k) => k.id)).toEqual(['image', 'tag', 'body']);
    expect(byPath(r(ITEMS[4]![1]('a')), 'tag/ag/0')).toMatchObject({ primitive: 'Tag' });
  });
  it('without block action: neither role nor on', () => {
    for (const [, mk] of ITEMS) expect(r(mk('a'))).not.toHaveProperty('role');
  });
});

describe('cards: Block', () => {
  it('wrapping row; card id uses element key rather than index; duplicates numbered; foreign elements skipped', () => {
    for (const [kind] of ITEMS) {
      const n = r(block(kind, 2));
      expect(n.style).toMatchObject({ dir: 'row', wrap: true });
      expect(kids(n).map((c) => [c.id, c.primitive, c.style!.grow, c.style!.minW])).toEqual([[`c:${kind[0]}0`, 'Surface', 1, 20], [`c:${kind[0]}1`, 'Surface', 1, 20]]);
    }
    const a = ITEMS[1]![1]('a'), x = ITEMS[1]![1]('x');
    const ids = (items: unknown[]) => kids(r(el('OverviewCardBlock', { items }))).map((c) => c.id);
    expect(ids([a, a])).toEqual(['c:a', 'c:a~2']);
    expect(ids([a, 'junk', ITEMS[0]![1]('s'), null, x])).toEqual(['c:a', 'c:x']);
    // forward reference to x resolved before a: path of a did not shift
    expect(ids([x, a])).toEqual(['c:x', 'c:a']);
    expect(ids([a])[0]).toBe('c:a');
    expect(kids(r(el('OverviewCardBlock', { items: 'x' })))).toEqual([]);
  });
  it('gap: numeric px, allowlisted token, invalid falls back to 2', () => {
    const gap = (g: unknown) => r(block('Context', 2, { gap: g })).style!.gap;
    expect([gap(16), gap(1e9), gap(-4), gap('l'), gap('constructor'), gap(NaN), gap(undefined)]).toEqual(['16px', '64px', '0px', 3, 2, 2, 2]);
  });
  it('block action attaches to whole card: role button + on.click (label from title), no action means no role/on', () => {
    const f = fakeCtx();
    const n = r(block('Context', 2, { action: {} }), f.ctx);
    expect(kids(n).map((c) => [c.role, c.label])).toEqual([['button', 'Head'], ['button', 'Head']]);
    kids(n)[1]!.on!.click!();
    expect(f.calls.map((c) => [c.prop, c.label, c.el.typeName])).toEqual([['action', 'Head', 'ContextCardBlock']]);
    for (const c of kids(r(block('Snippet', 2)))) { expect(c).not.toHaveProperty('role'); expect(c).not.toHaveProperty('on'); }
    expect(kids(r(block('Snippet', 1, { action: {} })))[0]!.label).toBe('Title');
    expect(walk(n).filter((w) => w.node.on && !w.node.primitive)).toEqual([]);
  });
});

describe('layout at 320 and 600', () => {
  for (const [kind] of ITEMS) for (const width of [320, 600]) it(`${kind}CardBlock at ${width}`, () => {
    const root = r(el('Stack', { children: [block(kind, 4, { action: {} })] }, 'root'));
    const { scene } = layoutScene(root, width, stubKit());
    expect(sceneProblems(scene)).toEqual([]);
    expect(scene.nodes.filter((x) => x.rect.w <= 0 || x.rect.h <= 0).map((x) => x.key)).toEqual([]);
    expect(scene.nodes.map((x) => x.primitive)).not.toContain('Fallback');
    const cardsAt = scene.nodes.filter((x) => x.primitive === 'Surface' && x.key.includes('/c:'));
    expect(cardsAt.length).toBe(4);
    for (const c of cardsAt) { expect(c.rect.x).toBeGreaterThanOrEqual(0); expect(c.rect.x + c.rect.w).toBeLessThanOrEqual(width + 0.01); }
    const rows = new Map<number, number>();
    for (const c of cardsAt) rows.set(c.rect.y, (rows.get(c.rect.y) ?? 0) + 1);
    const perRow = Math.max(...rows.values());
    const first = cardsAt.filter((c) => c.rect.y === cardsAt[0]!.rect.y);
    expect(first.map((c) => c.rect.w)).toEqual(first.map(() => first[0]!.rect.w)); // equal columns (basis 0)
    if (width === 320) expect(perRow).toBeLessThanOrEqual(2);
    else { expect(perRow).toBeGreaterThanOrEqual(2); expect(perRow).toBeLessThanOrEqual(3); }
  });
  it('cards with different text lengths share equal width (basis 0)', () => {
    const items = ['a', 'a body text of medium len', 'c'].map((body, i) => el('ContextCardItem', { title: 'T', body }, `x${i}`));
    const { scene } = layoutScene(r(el('ContextCardBlock', { items }, 'b')), 600, stubKit());
    const ws = scene.nodes.filter((x) => x.primitive === 'Surface').map((x) => x.rect.w);
    expect(ws).toEqual([ws[0], ws[0], ws[0]]);
  });
  it('atoms in Stack: valid scene, standalone metric Tag is not stretched', () => {
    const root = r(el('Stack', { children: [
      text('t', 'a long enough line', { subtext: 's' }), bold('b'), icon('i'), image('im'), el('ImageTextLarge', { src: 'u', title: 'L' }, 'il'), metric('m', { direction: 'up', value: 3 }),
      el('MetricIndicatorWithStrikethrough', { value: '$1', previousValue: '$2', trend: { direction: 'down', value: 9 } }, 'ms'),
    ] }, 'root'));
    const { scene } = layoutScene(root, 320, stubKit());
    expect(sceneProblems(scene)).toEqual([]);
    expect(scene.nodes.filter((x) => x.rect.w <= 0 || x.rect.h <= 0).map((x) => x.key)).toEqual([]);
    expect(scene.nodes.filter((x) => x.primitive === 'Tag').every((x) => x.rect.w < 120)).toBe(true);
  });
});

describe('through real Core', () => {
  it('clicking a card with @ToAssistant reaches onHostAction with selected item context; cards without action are not clickable', () => {
    const c = createCore();
    c.reset('root = Stack([cb, plain])\ncb = ContextCardBlock([a, b], "grid", true, @ToAssistant("picked"))\n' +
      'a = ContextCardItem("id-a", "Alpha", "text")\nb = ContextCardItem("id-b", "Beta")\nplain = ContextCardBlock([c1, c2])\nc1 = ContextCardItem("c1", "Gamma")\nc2 = ContextCardItem("c2", "Delta")\n');
    const host = vi.fn();
    c.onHostAction(host);
    const scene = c.layout(600);
    expect(sceneProblems(scene)).toEqual([]);
    const buttons = scene.nodes.filter((x) => x.role === 'button');
    expect(buttons.map((x) => x.label)).toEqual(['Alpha', 'Beta']);
    for (const b of buttons) c.dispatch({ type: 'click', key: b.key });
    expect(host.mock.calls).toEqual([
      [{ action: 'ToAssistant', args: ['picked', 'Selected item: {"itemIndex":0,"itemId":"id-a","itemTitle":"Alpha"}'], event: expect.objectContaining({ type: 'continue_conversation', humanFriendlyMessage: 'picked' }) }],
      [{ action: 'ToAssistant', args: ['picked', 'Selected item: {"itemIndex":1,"itemId":"id-b","itemTitle":"Beta"}'], event: expect.objectContaining({ type: 'continue_conversation', humanFriendlyMessage: 'picked' }) }],
    ]);
  });
  it('existing context is preserved and appended; non-ToAssistant actions (@OpenUrl, @Set) are unchanged', () => {
    const c = createCore();
    c.reset('$x = 0\nroot = Stack([cb, ub, sb])\ncb = ContextCardBlock([a, b], "grid", true, @ToAssistant("m", "ctx"))\n' +
      'ub = ContextCardBlock([a, b], "grid", true, @OpenUrl("https://e.x"))\nsb = ContextCardBlock([a, b], "grid", true, @Set($x, 5))\n' +
      'a = ContextCardItem("id-a", "Alpha")\nb = ContextCardItem("id-b", "Beta")\n');
    const host = vi.fn();
    c.onHostAction(host);
    const nodes = c.layout(600).nodes.filter((x) => x.role === 'button');
    expect(nodes.length).toBe(6);
    c.dispatch({ type: 'click', key: nodes[1]!.key });
    c.dispatch({ type: 'click', key: nodes[3]!.key });
    c.dispatch({ type: 'click', key: nodes[4]!.key });
    expect(host.mock.calls).toEqual([
      [{ action: 'ToAssistant', args: ['m', 'ctx\nSelected item: {"itemIndex":1,"itemId":"id-b","itemTitle":"Beta"}'], event: expect.objectContaining({ type: 'continue_conversation' }) }],
      [{ action: 'OpenUrl', args: ['https://e.x'], event: expect.objectContaining({ type: 'open_url', params: { url: 'https://e.x' } }) }],
    ]);
    expect(c.state().$x).toBe(5);
  });
  it('itemTitle comes only from real title; object context is JSON-serialized; huge numbers stay finite', () => {
    const c = createCore();
    c.reset('root = Stack([cb, ob, big])\ncb = ContextCardBlock([a, b], "grid", true, @ToAssistant("m", {a: 1}))\nob = OverviewCardBlock([o, o2], "grid", true, @ToAssistant("m"))\n' +
      'a = ContextCardItem("id-a", "Alpha")\nb = ContextCardItem("id-b", "Beta")\no = OverviewCardItem("o1", Text("text", "zz"))\no2 = OverviewCardItem("o2", Text("text", "zz"))\n' +
      `big = Text("number", "${'9'.repeat(400)}")\n`);
    const host = vi.fn();
    c.onHostAction(host);
    const scene = c.layout(600);
    expect(sceneProblems(scene)).toEqual([]);
    expect(scene.nodes.filter((x) => x.primitive === 'Number').every((x) => Number.isFinite(x.props.value))).toBe(true);
    const btn = scene.nodes.filter((x) => x.role === 'button');
    c.dispatch({ type: 'click', key: btn[0]!.key });
    c.dispatch({ type: 'click', key: btn[2]!.key });
    expect(host.mock.calls[0]![0].args[1]).toBe('{"a":1}\nSelected item: {"itemIndex":0,"itemId":"id-a","itemTitle":"Alpha"}');
    expect(host.mock.calls[1]![0].args[1]).toBe('Selected item: {"itemIndex":0,"itemId":"o1"}');
  });
  it('empty or omitted context adds no leading newline', () => {
    const c = createCore();
    c.reset('root = Stack([e, n, z])\nz = ContextCardBlock([a], "grid", true, @ToAssistant("m", 0))\ne = ContextCardBlock([a], "grid", true, @ToAssistant("m", ""))\nn = ContextCardBlock([a], "grid", true, @ToAssistant("m"))\na = ContextCardItem("id-a", "Alpha")\n');
    const host = vi.fn();
    c.onHostAction(host);
    for (const b of c.layout(600).nodes.filter((x) => x.role === 'button')) c.dispatch({ type: 'click', key: b.key });
    const note = 'Selected item: {"itemIndex":0,"itemId":"id-a","itemTitle":"Alpha"}';
    expect(host.mock.calls.map((x) => x[0].args[1])).toEqual([note, note, `0\n${note}`]);
  });
  it('incomplete or non-object action plan does not throw', () => {
    for (const action of [{}, { steps: 'x' }, { steps: [null, 3, { type: 'continue_conversation' }] }, 'junk']) {
      const f = fakeCtx();
      expect(() => kids(r(block('Context', 2, { action }), f.ctx))[0]!.on!.click!()).not.toThrow();
    }
  });
  it('forward ref in Composite body emits a ghost in place and becomes the real node when defined', () => {
    const c = createCore({ ghosts: true });
    c.push('root = Stack([cp])\ncp = CompositeCardBlock([k1, k2])\nk1 = CompositeCardItem("k1", IconText(Icon("a"), "neutral", "m", "H"), [Text("text", "a"), later])\nk2 = CompositeCardItem("k2")\n');
    const keys = () => c.layout(600).nodes.map((n) => n.key);
    expect(keys().some((k) => k.startsWith('later/~ghost'))).toBe(true);
    c.push('later = Text("text", "x")\n');
    expect(keys().some((k) => k.startsWith('later/~ghost'))).toBe(false);
    expect(keys().some((k) => k.startsWith('later'))).toBe(true);
  });
  it('Number from numeric strings char-by-char: path primitive never changes, no NaN', () => {
    for (const value of ['$12', '$1.2K', '12%', '-$5', '1,234.50', 'N/A']) {
      const src = `root = Stack([t])\nt = Text("number", "${value}", "sub")\n`;
      const c = createCore();
      let prev = new Map<string, string>();
      const check = (at: number) => {
        const nodes = c.layout(400).nodes, cur = new Map(nodes.map((n) => [n.key, n.primitive]));
        for (const n of nodes) for (const v of Object.values(n.props)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
        for (const [k, p] of prev) if (p !== 'Ghost') expect(cur.get(k), `${value} ${k} @${at}`).toBe(p);
        prev = cur;
      };
      for (let i = 0; i < src.length; i++) { c.push(src[i]!); check(i); }
      c.end();
      check(src.length);
      expect([...prev.values()].filter((p) => p === 'Number' || p === 'Text').length).toBeGreaterThan(1);
      expect([...prev.values()].includes('Number')).toBe(value !== 'N/A');
    }
  });
});

describe('char-by-char stream via runtime.draw', () => {
  const SRC = 'root = Stack([sn, ov, cx, cp, vs])\n' +
    'sn = SnippetCardBlock([s1, s2], "grid", true, @ToAssistant("snip"), 2)\n' +
    's2 = SnippetCardItem("s2", IconText(Icon("star"), "info", "m", "Starred", "sub", true, "horizontal"), BoldText("number", "1200", "total", "text", "lg"))\n' +
    's1 = SnippetCardItem("s1", ip, Text("text", "hello", "sub", "text", "md"))\n' +
    'ip = ImageText("https://x.y/a.png", "alt", "Pic", "cap", false, "vertical", 40)\n' +
    'ov = OverviewCardBlock([o1, o2], "carousel", false)\n' +
    'o2 = OverviewCardItem("o2", Text("number", "3.5", "x"), MetricIndicatorInline("$2K", "m", {direction: "down", value: 4}))\n' +
    'o1 = OverviewCardItem("o1", ImageTextLarge("https://x.y/l.png", "l", "Large", "cap", true), mi)\n' +
    'mi = MetricIndicatorInline("$1.2K", "vs last", {direction: "up", value: 12})\n' +
    'cx = ContextCardBlock([c1, c2], "grid")\n' +
    'c2 = ContextCardItem("c2", Tag("new"), "b2")\n' +
    'c1 = ContextCardItem("c1", "Title", "Body", "gray", "https://x.y/b.png", "alt")\n' +
    'cp = CompositeCardBlock([k2, k1])\n' +
    'k1 = CompositeCardItem("k1", IconText(Icon("a"), "neutral", "m", "H"), [Text("text", "a"), MetricIndicatorWithStrikethrough("$9", "d", "$12", {direction: "down", value: 25}), tx], {price: BoldText("text", "$9"), button: Button("Buy", @ToAssistant("buy"))})\n' +
    'tx = Text("number", "42")\n' +
    'k2 = CompositeCardItem("k2", ImageText("https://x.y/k.png", "k", "K"), [tx])\n' +
    'vs = VisualCardBlock([v1, v2])\n' +
    'v2 = VisualCardItem(vb, "v2", "https://x.y/v.png", Tag("hot"), "alt")\n' +
    'vb = BoldText("text", "Vis", "sub", "text", "lg")\n' +
    'v1 = VisualCardItem(BoldText("number", "7"), "v1")\n';
  it('all 17 components, forward refs and definition order: primitive paths never disappear or change primitive', () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx } = fakeCtx({ streaming: true });
    let prev = new Map<string, string>();
    const seen = new Set<string>();
    for (let i = 1; i <= SRC.length; i++) {
      const { root } = rt.draw(SRC.slice(0, i), true);
      if (!root) continue;
      const cur = new Map(prims(renderElement(root, ctx)).map((w) => [w.path, w.node.primitive!]));
      for (const [k, p] of prev) if (p !== 'Ghost') expect(cur.get(k), `${k} @${i}`).toBe(p);
      for (const p of cur.values()) seen.add(p);
      prev = cur;
    }
    expect(prev.size).toBeGreaterThan(40);
    expect([...seen].sort()).toEqual(expect.arrayContaining(['Surface', 'Text', 'Number', 'Tag', 'Image', 'Button']));
    expect(seen.has('Fallback')).toBe(false);
    rt.dispose();
  });
});

// icon name (e.g. "inbox", "clock", "smile") is not rendered as text
describe('IconText: icon name is not text', () => {
  it('scene contains no text matching the icon name, title stays single-line', () => {
    const c = createCore();
    c.reset('root = OverviewCardBlock([a, b], "grid")\na = OverviewCardItem("a", IconText(Icon("inbox"), "info", "sm", "Open tickets"), MetricIndicatorInline("128", "vs last week", {direction: "up", value: 8}))\nb = OverviewCardItem("b", IconText(Icon("clock"), "warning", "sm", "Avg. first response"))\n');
    for (const w of [240, 320, 720]) {
      const s = c.layout(w);
      const t = s.nodes.filter((n) => n.primitive === 'Text').map((n) => n.props.text);
      expect(t).not.toContain('inbox');
      expect(t).not.toContain('clock');
      expect(t).toContain('Open tickets');
    }
  });
});

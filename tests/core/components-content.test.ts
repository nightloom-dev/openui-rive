import { describe, expect, it } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { registry, renderElement } from '../../src/modules/core/components/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import { createCore } from '../../src/modules/core/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { cut, streamCheck } from './ac4';
import { el, fakeCtx } from './fake-ctx';

const NAMES = ['Callout', 'TextCallout', 'CodeBlock', 'InlineHeader', 'Separator', 'Tag', 'TagBlock', 'Icon', 'IconButton', 'ListBlock', 'ListItem', 'EntityList', 'Image'];
const kids = (n: VNode) => n.children ?? [];
const r = (e: ReturnType<typeof el>, ctx = fakeCtx().ctx) => renderElement(e, ctx);
/** Nodes with owner/id path from the root. */
function walk(n: VNode, path: string[] = []): { path: string; node: VNode }[] {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  return [{ path: p.join('/'), node: n }, ...kids(n).flatMap((c) => walk(c, p))];
}
const prims = (n: VNode) => walk(n).filter((w) => w.node.primitive);
const texts = (n: VNode) => walk(n).filter((w) => w.node.text).map((w) => w.node.text!.text);
const at = (n: VNode, path: string) => walk(n).find((w) => w.path === path)?.node;

describe('registry', () => {
  it('13 components without Fallback', () => {
    for (const name of NAMES) {
      expect(registry).toHaveProperty(name);
      expect(prims(r(el(name, {}))).map((w) => w.node.primitive)).not.toContain('Fallback');
    }
  });
});

describe('Callout / TextCallout', () => {
  const cases: [string, string][] = [['info', 'accent'], ['success', 'positive'], ['warning', 'warning'], ['error', 'negative'], ['danger', 'negative'], ['neutral', 'neutral'], ['warn', 'neutral'], ['constructor', 'neutral']];
  for (const name of ['Callout', 'TextCallout']) it(`${name}: variant -> tone, title label + description body`, () => {
    for (const [variant, tone] of cases) {
      expect(r(el(name, { variant, title: 'T', description: 'D' }))).toMatchObject({ primitive: 'Surface', props: { variant: 'inset', tone } });
    }
    const n = r(el(name, { variant: 'info', title: 'T', description: 'D' }, 'c'));
    expect(kids(n).map((c) => [c.id, c.primitive, c.props])).toEqual([
      ['title', 'Text', { text: 'T', style: 'label', tone: 'neutral' }], ['body', 'Text', { text: 'D', style: 'body', tone: 'neutral' }],
    ]);
    expect(kids(n).map((c) => c.text)).toEqual([{ style: 'label', text: 'T' }, { style: 'body', text: 'D' }]);
  });
  it('visible: false yields empty container, true or omitted renders', () => {
    expect(prims(r(el('Callout', { variant: 'info', title: 'T', description: 'D', visible: false })))).toEqual([]);
    expect(prims(r(el('Callout', { variant: 'info', title: 'T', description: 'D', visible: true }))).length).toBe(3);
    expect(prims(r(el('Callout', { variant: 'info', title: 'T', description: 'D' }))).length).toBe(3);
  });
});

describe('TextCallout and visible', () => {
  it('TextCallout signature has no visible prop: passing visible does not hide it', () => {
    expect(prims(r(el('TextCallout', { variant: 'info', title: 'T', description: 'D', visible: false }))).length).toBe(3);
  });
});

describe('CodeBlock / InlineHeader / Separator', () => {
  it('CodeBlock: Surface inset + Text code', () => {
    const n = r(el('CodeBlock', { language: 'ts', codeString: 'a\nb' }));
    expect(n).toMatchObject({ primitive: 'Surface', props: { variant: 'inset' } });
    expect(kids(n)[0]).toMatchObject({ primitive: 'Text', props: { text: 'a\nb', style: 'code' }, text: { style: 'code', text: 'a\nb' } });
  });
  it('InlineHeader: h3, caption only when description is present', () => {
    expect(texts(r(el('InlineHeader', { heading: 'H' })))).toEqual(['H']);
    const n = r(el('InlineHeader', { heading: 'H', description: 'd' }));
    expect(kids(n).map((c) => [c.id, c.props!.style, c.props!.text])).toEqual([['heading', 'h3', 'H'], ['description', 'caption', 'd']]);
  });
  it('Separator: horizontal h 1px, vertical w 1px + stretch', () => {
    expect(r(el('Separator', {}))).toMatchObject({ primitive: 'Divider', style: { h: '1px', minH: '1px', w: '100%', shrink: 1 } });
    expect(r(el('Separator', { orientation: 'vertical' }))).toMatchObject({ primitive: 'Divider', style: { w: '1px', self: 'stretch' } });
    expect(r(el('Separator', { orientation: 'vert' })).style).toEqual({ h: '1px', minH: '1px', w: '100%', shrink: 1 });
  });
});

describe('Tag / TagBlock / Icon / IconButton', () => {
  it('Tag: label, variant -> tone, unknown -> neutral', () => {
    const cases: [unknown, string][] = [['info', 'accent'], ['success', 'positive'], ['warning', 'warning'], ['danger', 'negative'], ['neutral', 'neutral'], ['warn', 'neutral'], [undefined, 'neutral']];
    for (const [variant, tone] of cases) expect(r(el('Tag', { text: 'x', variant }))).toMatchObject({ primitive: 'Tag', props: { label: 'x', tone }, text: { style: 'Tag', text: 'x' } });
  });
  it('prototype-property variant: Tag -> neutral, IconButton -> secondary', () => {
    expect(r(el('Tag', { text: 'x', variant: 'constructor' })).props!.tone).toBe('neutral');
    expect(r(el('IconButton', { name: 'x', icon: el('Icon', { name: 'x' }), variant: 'constructor' })).props!.variant).toBe('secondary');
  });
  it('TagBlock: wrapping row, id by index, non-strings skipped', () => {
    const n = r(el('TagBlock', { tags: ['a', 3, 'c'] }));
    expect(n.style).toMatchObject({ dir: 'row', wrap: true });
    expect(kids(n).map((c) => [c.id, c.primitive, c.props!.label])).toEqual([['0', 'Tag', 'a'], ['2', 'Tag', 'c']]);
  });
  it('Icon: Icon node with name, tone, size', () => {
    const n = r(el('Icon', { name: 'check' }));
    expect(n).toMatchObject({ primitive: 'Icon', props: { name: 'check', tone: 'neutral', size: 16 }, style: { w: 2, h: 2 } });
    expect(n.text).toBeUndefined();
  });
  it('IconButton: with name renders Icon and Text, without name renders only Icon', () => {
    const withLabel = r(el('IconButton', { name: 'Save', icon: el('Icon', { name: 'save' }) }));
    expect(kids(withLabel).map((c) => [c.primitive, c.props!.name ?? c.props!.text])).toEqual([['Icon', 'save'], ['Text', 'Save']]);
    const bare = r(el('IconButton', { name: '', icon: el('Icon', { name: 'save' }) }));
    expect(kids(bare).map((c) => c.primitive)).toEqual(['Icon']);
    expect(bare.label).toBe('save');
  });
  it('IconButton: label is name or icon name, role button, action handler', () => {
    const f = fakeCtx();
    const n = r(el('IconButton', { name: 'Save', icon: el('Icon', { name: 'save' }), action: {}, variant: 'tertiary' }), f.ctx);
    expect(n).toMatchObject({ primitive: 'Button', role: 'button', label: 'Save', props: { label: '', variant: 'tertiary' } });
    n.on!.click!();
    expect(f.calls.map((c) => [c.prop, c.label])).toEqual([['action', 'Save']]);
    expect(r(el('IconButton', { name: '', icon: el('Icon', { name: 'save' }) })).label).toBe('save');
    const none = r(el('IconButton', { name: 'S', icon: el('Icon', { name: 's' }), variant: 'ter' }));
    expect(none.on).toBeUndefined();
    expect(none.props!.variant).toBe('secondary');
  });
});

describe('ListBlock / ListItem / EntityList', () => {
  const item = (props: object, id = 'i') => el('ListItem', { title: 'T', ...props }, id);
  it('ListBlock: rows separated by Dividers, non-elements skipped, number adds indices', () => {
    const n = r(el('ListBlock', { items: [item({ subtitle: 'S' }, 'a'), 'junk', item({}, 'b')], variant: 'number' }));
    expect(kids(n).map((c) => [c.id, c.primitive])).toEqual([['r:a', undefined], ['dr:b', 'Divider'], ['r:b', undefined]]);
    expect(texts(n)).toEqual(['1.', 'T', 'S', '2.', 'T']);
    expect(texts(r(el('ListBlock', { items: [item({})] })))).toEqual(['T']);
  });
  it('only rows with an action are clickable: role button on title', () => {
    const f = fakeCtx();
    const n = r(el('ListBlock', { items: [item({ action: {}, actionLabel: 'Open' }, 'a'), item({}, 'b')] }), f.ctx);
    const [a, b] = ['r:a/text/title', 'r:b/text/title'].map((p) => walk(n).find((w) => w.path.endsWith(p))!.node);
    expect(a).toMatchObject({ primitive: 'Text', role: 'button', label: 'T' });
    a!.on!.click!();
    expect(f.calls.map((c) => c.label)).toEqual(['Open']);
    expect(b!.role).toBeUndefined();
    expect(b!.on).toBeUndefined();
  });
  it('variant: image and incomplete "numb" do not add numbers', () => {
    for (const variant of ['image', 'numb']) expect(texts(r(el('ListBlock', { items: [item({})], variant })))).toEqual(['T']);
  });
  it('foreign element in items is ignored; row id uses componentId rather than index', () => {
    const n = r(el('ListBlock', { items: [el('Stack', {}, 's'), item({}, 'x')] }));
    expect(kids(n).map((c) => c.id)).toEqual(['r:x']);
  });
  it('same item twice: sibling ids remain unique', () => {
    const a = item({}, 'a');
    const ids = kids(r(el('ListBlock', { items: [a, a] }))).map((c) => c.id);
    expect(ids).toEqual(['r:a', 'dr:a~2', 'r:a~2']);
    expect(new Set(ids).size).toBe(3);
  });
  it('duplicates numbered by occurrence count: forward ref before duplicate preserves second item path', () => {
    const [a, x] = [item({}, 'a'), item({ title: 'X' }, 'x')];
    const paths = (items: unknown[]) => kids(r(el('ListBlock', { items }))).map((c) => c.id);
    expect(paths([a, a])).toEqual(['r:a', 'dr:a~2', 'r:a~2']);
    expect(paths([x, a, a])).toEqual(expect.arrayContaining(['r:a~2', 'dr:a~2']));
  });
  it('subtitle uses caption style', () => {
    expect(at(r(item({ subtitle: 'S' })), 'i/text/subtitle')).toMatchObject({ props: { text: 'S', style: 'caption' } });
  });
  it('ListItem: image when src present, caption subtitle', () => {
    const n = r(item({ subtitle: 'S', image: { src: 'u', alt: 'A' } }));
    expect(prims(n).map((w) => [w.path.split('/').slice(1).join('/'), w.node.primitive])).toEqual([['image', 'Image'], ['text/title', 'Text'], ['text/subtitle', 'Text']]);
    expect(at(n, 'i/image')).toMatchObject({ props: { src: 'u' }, label: 'A', style: { w: 6, h: 6 } });
    expect(prims(r(item({ image: { src: '', alt: 'A' } }))).map((w) => w.node.primitive)).toEqual(['Text']);
  });
  it('EntityList: header, rows, footer with equal columns and Dividers between', () => {
    const rows = [{ left: 'a', right: '1' }, { left: 'b', right: '2' }];
    const n = r(el('EntityList', { rows, header: { left: 'H', right: 'V' }, footer: { left: 'F', right: '3' } }));
    expect(kids(n).map((c) => c.id)).toEqual(['h', 'dr0', 'r0', 'dr1', 'r1', 'df', 'f']);
    expect(texts(n)).toEqual(['H', 'V', 'a', '1', 'b', '2', 'F', '3']);
    expect(kids(kids(n)[0]!).map((c) => c.style)).toEqual([{ grow: 1, w: 0 }, { grow: 1, w: 0 }]);
    const styles = (x: VNode) => walk(x).filter((w) => w.node.text).map((w) => w.node.text!.style);
    expect(styles(n)).toEqual(['label', 'label', 'body', 'body', 'body', 'body', 'label', 'label']);
    expect(texts(r(el('EntityList', { rows: [{ left: 'a' }, 5, null, { left: '', right: '' }] })))).toEqual(['a', '']);
  });
});

describe('Image', () => {
  it('src -> Image with alt label and 16:9 aspect; without src -> Ghost block', () => {
    const n = r(el('Image', { alt: 'cat', src: 'u' }, 'im'));
    expect(prims(n).map((w) => [w.path, w.node.primitive])).toEqual([['im/image', 'Image']]);
    expect(at(n, 'im/image')).toMatchObject({ props: { src: 'u' }, label: 'cat', style: { aspect: 16 / 9 } });
    const g = r(el('Image', { alt: 'cat' }, 'im'));
    expect(prims(g).map((w) => [w.path, w.node.primitive])).toEqual([['im/ghost', 'Ghost']]);
    expect(at(g, 'im/ghost')!.props).toEqual({ kind: 'block' });
  });
});

describe('Image without src and ghosts mode', () => {
  const bare = (ghosts: boolean, props: Record<string, unknown>) => r(el('Image', props, 'im'), fakeCtx({ ghosts }).ctx);
  for (const props of [{ alt: 'cat' }, { alt: 'cat', src: '' }]) {
    it(`${JSON.stringify(props)}: ghosts=false emits empty Image at image path, ghosts=true emits Ghost`, () => {
      expect(prims(bare(false, props)).map((w) => [w.path, w.node.primitive])).toEqual([['im/image', 'Image']]);
      expect(at(bare(false, props), 'im/image')).toMatchObject({ props: { src: '' }, label: 'cat' });
      expect(prims(bare(true, props)).map((w) => [w.path, w.node.primitive])).toEqual([['im/ghost', 'Ghost']]);
    });
  }
  const text = 'root = Image("alt", "https://x/y.png")';
  const cardText = 'root = Card([Stack([ImageText("t", "s", "https://x/y.png", "alt"), ImageBlock("alt", "https://x/y.png")])])';
  for (const program of [text, cardText]) for (const ghosts of [false, true]) {
    it(`char-by-char stream ${program.slice(0, 24)}..., ghosts=${ghosts}: zero stability violations${ghosts ? '' : ', no Ghost emitted'}`, () => {
      const r = streamCheck(program, [...program], { ghosts, elements: true });
      expect(r.viol).toEqual([]);
      if (!ghosts) expect(r.sawGhost).toBe(false);
    });
  }
});

describe('incomplete data', () => {
  it('malformed props: does not throw, no Fallback, no undefined or NaN in props', () => {
    const junk = [{}, { title: 3, description: [], variant: 5, text: {}, tags: 'x', items: 7, rows: 'x', header: 3, footer: [], image: 'x', src: 4, name: null, icon: 5, orientation: 2, visible: 'no' },
      { items: [null, 3, el('Stack')], rows: [[], { left: 1 }], tags: [null, {}], icon: el('Icon', {}), image: null }];
    for (const name of NAMES) for (const props of junk) {
      const n = r(el(name, props));
      for (const { node } of walk(n)) {
        expect(node.primitive).not.toBe('Fallback');
        for (const v of Object.values(node.props ?? {})) expect(typeof v === 'number' ? Number.isFinite(v) : v !== undefined).toBe(true);
        if (node.text) expect(typeof node.text.text).toBe('string');
        if (node.primitive === 'Text') expect(typeof node.props?.text).toBe('string');
      }
    }
  });
});

describe('layout', () => {
  it('all containers in Stack: valid scene, primitive nodes have height > 0', () => {
    const icon = el('Icon', { name: 'star' }, 'ic');
    const root = r(el('Stack', { children: [
      el('Callout', { variant: 'info', title: 'T', description: 'D' }, 'c'), el('TextCallout', { variant: 'danger', title: 'T' }, 'tc'),
      el('CodeBlock', { language: 'js', codeString: 'x' }, 'cb'), el('InlineHeader', { heading: 'H', description: 'd' }, 'ih'),
      el('Separator', {}, 'sp'), el('TagBlock', { tags: ['a', 'b'] }, 'tb'), icon,
      el('IconButton', { name: 'Go', icon, action: {} }, 'ib'), el('Tag', { text: 'x' }, 'tg'),
      el('ListBlock', { items: [el('ListItem', { title: 'A', subtitle: 's', image: { src: 'u', alt: 'a' }, action: {} }, 'li')], variant: 'number' }, 'lb'),
      el('EntityList', { rows: [{ left: 'a', right: 'b' }], header: { left: 'H', right: 'V' } }, 'el'),
      el('Image', { alt: 'a', src: 'u' }, 'im'), el('Image', { alt: 'a' }, 'gh'),
    ] }, 'root'));
    const { scene } = layoutScene(root, 600, stubKit());
    expect(sceneProblems(scene)).toEqual([]);
    expect(scene.nodes.filter((x) => x.rect.h <= 0 || x.rect.w <= 0).map((x) => x.key)).toEqual([]);
    expect(scene.nodes.map((x) => x.primitive)).not.toContain('Fallback');
    const im = scene.nodes.find((x) => x.key === 'im/image')!;
    expect(im.rect.w / im.rect.h).toBeCloseTo(16 / 9);
    const lone = layoutScene(r(el('Stack', { children: [el('Tag', { text: 'x' }, 'tg')] })), 600, stubKit()).scene.nodes[0]!;
    expect(lone.rect.w).toBeLessThan(300);
    const sep = (dir: string) => layoutScene(r(el('Stack', { direction: dir, children: [el('Tag', { text: 'a' }, 'a'), el('Separator', {}, 's'), el('Tag', { text: 'b' }, 'b')] })), 600, stubKit()).scene.nodes.find((x) => x.primitive === 'Divider')!.rect;
    expect(sep('row').w).toBeGreaterThan(50);
    expect(sep('column')).toMatchObject({ w: 600, h: 1 });
    const row = createCore();
    row.push('root = Stack([left, im], "row")\nleft = Stack([TextContent("a"), Separator(), TextContent("b")])\nim = Image("x", "https://e.x/y.png")\n');
    row.end();
    const dv = row.layout(600).nodes.find((x) => x.primitive === 'Divider')!;
    expect(dv.rect.h).toBe(1);
    const vs = layoutScene(r(el('Stack', { direction: 'row', children: [el('Tag', { text: 'a' }, 'a'), el('Separator', { orientation: 'vertical' }, 'v'), el('Tag', { text: 'b' }, 'b')] })), 600, stubKit()).scene.nodes;
    expect(vs.find((x) => x.primitive === 'Divider')!.rect.h).toBeGreaterThan(5);
  });
});

describe('char-by-char stream via runtime.draw', () => {
  // [minimum count of primitive nodes at stream end, program]
  const PROGRAMS: [number, string][] = [
    [14,
      'root = Stack([c, tc, cb, ih, sp, tg, tb, ic, ib])\nc = Callout("warning", "Title", "Body text", true)\ntc = TextCallout("danger", "T2", "D2")\n' +
      'cb = CodeBlock("ts", "let x = 1")\nih = InlineHeader("Head", "Sub")\nsp = Separator("vertical", true)\ntg = Tag("new", ic, "md", "success")\n' +
      'tb = TagBlock(["a", "bb"], "sm")\nic = Icon("star", "x")\nib = IconButton("Save", ic, @ToAssistant("go"), "primary", "small", "circle")\n'],
    [19,
      'root = Stack([lb, en, im])\nlb = ListBlock([a, b], "number", "small")\na = ListItem("One", "sub", {src: "u1", alt: "A"}, "Open", @ToAssistant("go"))\n' +
      'b = ListItem("Two", "s2")\nen = EntityList([{left: "k", right: "v", rightVariant: "number"}, {left: "k2", right: "v2"}], "default", {left: "H", right: "V"}, {left: "F", right: "9"})\n' +
      'im = Image("alt text", "https://x.y/z.png")\n'],
    // ref item and inline item: unresolved ref is omitted from array without shifting item keys
    [5,
      'root = Stack([lb])\nlb = ListBlock([a, ListItem("Three", "s3")], "number")\na = ListItem("One")\n'],
    [5,
      'root = Stack([lb])\nlb = ListBlock([a, b])\nb = ListItem("Bee", "s")\na = ListItem("One", "sub", {src: "u", alt: "A"}, "Open", @ToAssistant("go"))\n'],
  ];
  for (const [min, src] of PROGRAMS) it(src.slice(0, 40), () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx } = fakeCtx({ streaming: true });
    let prev = new Map<string, string>();
    let sawImage = false;
    for (let i = 1; i <= src.length; i++) {
      const { root } = rt.draw(src.slice(0, i), true);
      if (!root) continue;
      const cur = new Map(prims(renderElement(root, ctx)).map((w) => [w.path, w.node.primitive!]));
      // Image Ghost at image/ghost gives way to Image at image/image — not a primitive change on the same path
      for (const [k, p] of prev) if (p !== 'Ghost') expect(cur.get(k), `${k} @${i}`).toBe(p);
      sawImage ||= [...cur.values()].includes('Image');
      prev = cur;
    }
    expect(prev.size).toBeGreaterThan(min);
    expect(sawImage).toBe(src.includes('Image(') || src.includes('src:'));
    rt.dispose();
  });

  it('visible bound to $show through real Core: false hides, true renders, unset renders', () => {
    const nodes = (show: string) => {
      const c = createCore();
      c.push(`${show}root = Stack([c])\nc = Callout("info", "T", "D", $show)\n`);
      c.end();
      return c.layout(400).nodes.map((x) => x.primitive);
    };
    expect(nodes('$show = false\n')).toEqual([]);
    expect(nodes('$show = true\n')).toEqual(['Surface', 'Text', 'Text']);
  });
  it('visible: Callout without fourth argument renders, literal false hides through Core', () => {
    const nodes = (args: string) => {
      const c = createCore();
      c.push(`root = Stack([c])\nc = Callout("info", "T", "D"${args})\n`);
      c.end();
      return c.layout(400).nodes.map((x) => x.primitive);
    };
    expect(nodes('')).toEqual(['Surface', 'Text', 'Text']);
    expect(nodes(', false')).toEqual([]);
  });
  it('known case: literal false as last argument causes Surface to appear then disappear', () => {
    const src = 'root = Stack([c])\nc = Callout("info", "T", "D", false)\n';
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx } = fakeCtx({ streaming: true });
    const counts = [...src].map((_, i) => { const { root } = rt.draw(src.slice(0, i + 1), true); return root ? prims(renderElement(root, ctx)).length : 0; });
    expect(Math.max(...counts)).toBeGreaterThan(0);
    expect(counts.at(-1)).toBe(0);
    rt.dispose();
  });
});

describe('CoreOptions.ghosts default', () => {
  it('createCore() with no options: Image without src renders Image, not Ghost; with ghosts: true renders Ghost', () => {
    const c = createCore();
    c.reset('root = Image("a")');
    expect(c.layout(320).nodes.map((n) => n.primitive)).not.toContain('Ghost');
    const g = createCore({ ghosts: true });
    g.reset('root = Image("a")');
    expect(g.layout(320).nodes.map((n) => n.primitive)).toContain('Ghost');
  });
});

describe('Callout in stream (settings toast)', () => {
  const toast = '$saved = false\nroot = Stack([t, toast])\nt = TextContent("x")\ntoast = Callout("success", "Saved", "Your settings have been updated.", $saved)\n';
  const plain = 'root = Stack([t, note])\nt = TextContent("x")\nnote = Callout("info", "Note", "Shown after its line.")\n';
  it('toast with visible=$saved (false) does not flicker while streaming: 0 violations at chunk 1 and 7, ghosts on/off', () => {
    for (const n of [1, 7]) for (const ghosts of [true, false]) {
      const r = streamCheck(toast, cut(toast, n), { ghosts });
      expect(r.viol).toEqual([]);
      expect(r.final.nodes.some((x) => x.key.startsWith('toast'))).toBe(false);
    }
  });
  it('Callout without visible appears at end of its line and stays', () => {
    const c = createCore();
    c.push(plain.slice(0, -1));
    expect(c.layout(400).nodes.some((x) => x.key.startsWith('note') && x.primitive !== 'Ghost')).toBe(false); // note/~ghost is allowed
    c.push('\n');
    expect(c.layout(400).nodes.filter((x) => x.key.startsWith('note')).map((x) => x.primitive)).toContain('Surface');
    expect(streamCheck(plain, cut(plain, 1)).viol).toEqual([]);
  });
});

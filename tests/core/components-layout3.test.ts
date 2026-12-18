import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene, type SceneNode } from '../../src/contracts/index';
import { registry, renderElement } from '../../src/modules/core/components/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import { createCore } from '../../src/modules/core/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { El, VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { cut, streamCheck } from './ac4';
import { el, fakeCtx } from './fake-ctx';

const NAMES = ['Accordion', 'AccordionItem', 'Steps', 'StepsItem', 'Carousel', 'Modal', 'ImageBlock', 'ImageGallery', 'EditableTable'];
const kids = (n: VNode) => n.children ?? [];
const byId = (n: VNode, id: string) => kids(n).find((c) => c.id === id)!;
/** Nodes with owner/id path from the root. */
function walk(n: VNode, path: string[] = []): { path: string; node: VNode }[] {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  return [{ path: p.join('/'), node: n }, ...kids(n).flatMap((c) => walk(c, p))];
}
const prims = (n: VNode) => walk(n).filter((w) => w.node.primitive);
const texts = (n: VNode) => walk(n).filter((w) => w.node.text).map((w) => w.node.text!.text);
const find = (n: VNode, label: string) => walk(n).find((w) => w.node.label === label)!.node;
const T = (text: string, id = 't') => el('TextContent', { text }, id);

const item = (value: string, text: string, id: string) => el('AccordionItem', { value, trigger: value.toUpperCase(), content: [T(text, `x${id}`)] }, id);
const acc = (id = 'acc') => el('Accordion', { items: [item('a', 'AA', 'i1'), item('b', 'BB', 'i2')] }, id);
const slides = (id = 'car') => el('Carousel', { children: [[T('S1', 'c1')], [T('S2', 'c2')], [T('S3', 'c3')]] }, id);

describe('registry and incomplete data', () => {
  it('9 components without Fallback; malformed props do not throw or emit undefined/NaN', () => {
    const { ctx } = fakeCtx();
    for (const name of NAMES) {
      expect(registry).toHaveProperty(name);
      for (const props of [{}, { items: 5, children: 'x', images: [null, 1, 'x', {}], columns: [null, 3], data: [7, { values: 4 }], open: undefined, title: 3 }]) {
        const n = renderElement(el(name, props), ctx);
        expect(n.primitive).not.toBe('Fallback');
        for (const { node } of walk(n)) for (const v of Object.values(node.props ?? {})) expect(['string', 'boolean']).toContain(typeof v);
      }
    }
  });
});

describe('Accordion', () => {
  it('header is a button-role header Surface, collapsed by default; click toggles open/close', () => {
    const { ctx } = fakeCtx();
    const e = acc();
    let n = renderElement(e, ctx);
    expect(kids(n).map((i) => [i.id, kids(i).length])).toEqual([['i:i1', 1], ['i:i2', 1]]);
    expect(find(n, 'A')).toMatchObject({ id: 'head', primitive: 'Surface', role: 'button', props: { variant: 'header' } });
    expect(texts(n)).toEqual(['A', 'B']);
    find(n, 'A').on!.click!();
    n = renderElement(e, ctx);
    expect(texts(n)).toEqual(['A', 'AA', 'B']);
    find(n, 'B').on!.click!(); // clicking another item closes the first
    expect(texts(renderElement(e, ctx))).toEqual(['A', 'B', 'BB']);
    find(renderElement(e, ctx), 'B').on!.click!();
    expect(texts(renderElement(e, ctx))).toEqual(['A', 'B']);
  });
  it('open item is tracked by key rather than index: forward ref does not switch it', () => {
    const { ctx, locals } = fakeCtx();
    locals.set('acc/open', 'i2');
    const half = el('Accordion', { items: [item('b', 'BB', 'i2')] }, 'acc');
    expect(texts(renderElement(half, ctx))).toEqual(['B', 'BB']);
    expect(texts(renderElement(acc(), ctx))).toEqual(['A', 'B', 'BB']); // i1 appeared first
  });
  it('two Accordions do not share state; duplicate item keeps unique keys', () => {
    const { ctx } = fakeCtx();
    const [x, y] = [acc('a1'), acc('a2')];
    find(renderElement(x, ctx), 'A').on!.click!();
    expect(texts(renderElement(y, ctx))).toEqual(['A', 'B']);
    const dup = el('Accordion', { items: [item('a', 'AA', 'i1'), item('a', 'AA', 'i1')] }, 'd');
    expect(kids(renderElement(dup, ctx)).map((i) => i.id)).toEqual(['i:i1', 'i:i1~2']);
  });
});

describe('Steps / StepsItem', () => {
  it('numbered Tag, label title, body details; numbers follow order', () => {
    const e = el('Steps', { items: [el('StepsItem', { title: 'T1', details: 'D1' }, 's1'), el('StepsItem', { title: 'T2', details: 'D2' }, 's2')] });
    const n = renderElement(e, fakeCtx().ctx);
    expect(kids(n).map((r) => r.id)).toEqual(['s:s1', 's:s2']);
    expect(prims(n).map((w) => [w.node.primitive, w.node.props!.label ?? w.node.props!.text, w.node.props!.style])).toEqual([
      ['Tag', '1', undefined], ['Text', 'T1', 'label'], ['Text', 'D1', 'body'],
      ['Tag', '2', undefined], ['Text', 'T2', 'label'], ['Text', 'D2', 'body'],
    ]);
    expect(prims(renderElement(el('StepsItem', { title: 'x', details: 'y' }), fakeCtx().ctx)).map((w) => w.node.primitive)).toEqual(['Text', 'Text']);
  });
});

describe('Carousel', () => {
  const shown = (n: VNode) => texts(byId(n, 'frame'));
  it('single slide, "i / n" caption, navigation buttons clamp at bounds', () => {
    const { ctx } = fakeCtx();
    const e = slides();
    let n = renderElement(e, ctx);
    const caption = () => (walk(n).find((w) => w.node.id === 'caption')!.node.props!.text);
    const press = (id: 'prev' | 'next') => { byId(byId(n, 'bar'), id).on!.click!(); n = renderElement(e, ctx); };
    expect(byId(n, 'frame').clip).toBe(true);
    expect([shown(n), caption(), byId(byId(n, 'bar'), 'prev').props!.disabled]).toEqual([['S1'], '1 / 3', true]);
    expect([byId(byId(n, 'bar'), 'prev').props!.variant, byId(byId(n, 'bar'), 'next').props!.variant]).toEqual(['tertiary', 'tertiary']);
    press('prev');
    expect(shown(n)).toEqual(['S1']);
    press('next'); press('next');
    expect([shown(n), caption(), byId(byId(n, 'bar'), 'next').props!.disabled]).toEqual([['S3'], '3 / 3', true]);
    press('next');
    expect(shown(n)).toEqual(['S3']);
    press('prev');
    expect(shown(n)).toEqual(['S2']);
  });
  it('active slide is tracked by key rather than index', () => {
    const { ctx, locals } = fakeCtx();
    locals.set('car/slide', { key: 'c2', i: 1 });
    expect(shown(renderElement(el('Carousel', { children: [[T('S2', 'c2')]] }, 'car'), ctx))).toEqual(['S2']);
    expect(shown(renderElement(slides(), ctx))).toEqual(['S2']);
    expect(walk(renderElement(el('Carousel', {}), ctx)).find((w) => w.node.id === 'caption')!.node.props!.text).toBe('0 / 0');
  });
});

describe('Modal', () => {
  const modal = (open: unknown) => el('Modal', { title: 'Dlg', open, children: [T('body')] }, 'mo');
  it('closed (false, undefined) yields empty container; open emits Scrim and modal Surface, click sets local shut', () => {
    const { ctx, fields, locals } = fakeCtx();
    for (const open of [false, undefined]) expect(prims(renderElement(modal(open), ctx))).toEqual([]);
    const n = renderElement(modal(true), ctx);
    const scrim = byId(n, 'scrim');
    expect(scrim).toMatchObject({ primitive: 'Scrim', overlay: true, role: 'button' });
    const surface = byId(scrim, 'modal');
    expect(surface).toMatchObject({ primitive: 'Surface', props: { variant: 'modal' }, style: { maxW: 60 } });
    expect(texts(surface)).toEqual(['Dlg', 'body', 'Close']);
    expect(byId(surface, 'title').props!.style).toBe('h2');
    scrim.on!.click!();
    expect(locals.get('mo/shut')).toBe(true); // literal open: local state only, not written to form fields
    expect(fields.size).toBe(0);
    expect(prims(renderElement(modal(true), ctx))).toEqual([]);
  });
  it('open with $binding reads/writes via ctx.field: field value takes precedence', () => {
    const { ctx, fields } = fakeCtx();
    const bound = (v: unknown) => ({ __reactive: 'assign', target: '$o', expr: v });
    fields.set('/mo:open', true);
    const n = renderElement(modal(bound(false)), ctx);
    expect(prims(n).length).toBeGreaterThan(0);
    find(n, 'Close').on!.click!();
    expect(fields.get('/mo:open')).toBe(false);
  });
});

describe('ImageBlock / ImageGallery / EditableTable', () => {
  it('ImageBlock: Image and alt caption; without src renders Ghost', () => {
    const { ctx } = fakeCtx();
    const n = renderElement(el('ImageBlock', { src: 'u.png', alt: 'Cat' }), ctx);
    expect(prims(n).map((w) => [w.node.primitive, w.node.props])).toEqual([['Image', { src: 'u.png' }], ['Text', { text: 'Cat', style: 'caption', tone: 'neutral' }]]);
    expect(prims(renderElement(el('ImageBlock', { src: 'u.png' }), ctx)).map((w) => w.node.primitive)).toEqual(['Image']);
    expect(prims(renderElement(el('ImageBlock', {}), ctx)).map((w) => w.node.primitive)).toEqual(['Ghost']);
  });
  it('ImageGallery: wrapping row with details caption', () => {
    const n = renderElement(el('ImageGallery', { images: [{ src: 'a.png', alt: 'A', details: 'dA' }, { src: 'b.png' }] }), fakeCtx().ctx);
    expect(n.style).toMatchObject({ dir: 'row', wrap: true });
    expect(prims(n).map((w) => [w.path, w.node.primitive])).toEqual([['imagegallery/g0/image', 'Image'], ['imagegallery/g0/caption', 'Text'], ['imagegallery/g1/image', 'Image']]);
    expect(texts(n)).toEqual(['dA']);
  });
  it('EditableTable: columns and values render like Table', () => {
    const n = renderElement(el('EditableTable', {
      columns: [{ type: 'text', key: 'n', header: 'Name' }, { type: 'number', key: 'a', header: 'Age' }],
      data: [{ id: '1', values: ['Bob', 5] }, { id: '2', values: ['Eve'] }],
    }), fakeCtx().ctx);
    expect(n.primitive).toBe('Surface');
    expect(texts(n)).toEqual(['Name', 'Age', 'Bob', '5', 'Eve', '']);
  });
});

// ---- real layout and real Core ----
const PROGRAM = [
  'root = Stack([acc, car, st, mo, ib, ig, et, btn])',
  'acc = Accordion([b, a])',
  'b = AccordionItem("b", "Second", [TextContent("BBB")])',
  'a = AccordionItem("a", "First", [TextContent("AAA")])',
  'car = Carousel([[c1], [c2]])',
  'c2 = TextContent("slide two")',
  'c1 = TextContent("slide one")',
  'st = Steps([y, x])',
  'x = StepsItem("One", "first")',
  'y = StepsItem("Two", "second")',
  'mo = Modal("Dialog", true, [TextContent("modal body")])',
  'ib = ImageBlock("http://x/i.png", "Pic")',
  'ig = ImageGallery([{src: "http://x/1.png", alt: "A", details: "d1"}, {src: "http://x/2.png"}])',
  'et = EditableTable("t", [{type: "text", key: "n", header: "Name"}], [{id: "1", values: ["Bob"]}])',
  'btn = Button("Go")',
  '',
].join('\n');
const OPEN = 'root = Stack([btn, mo, TextContent("page text")])\n$open = false\nbtn = Button("Open", @Set($open, true))\nmo = Modal("Dlg", $open, [TextContent("hi")])\n';

describe('layout', () => {
  const kit = stubKit();
  const sceneOf = (src: string, w: number) => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { root } = rt.draw(src, false);
    const s = layoutScene(renderElement(root!, fakeCtx().ctx), w, kit).scene;
    rt.dispose();
    return s;
  };
  const sizeOk = (s: Scene) => s.nodes.filter((n) => n.rect.w <= 0 || n.rect.h <= 0).map((n) => n.key);
  for (const w of [320, 600]) it(`program with all 9 components at ${w}: valid scene, no empty rects`, () => {
    const s = sceneOf(PROGRAM, w);
    expect(sceneProblems(s)).toEqual([]);
    expect(sizeOk(s)).toEqual([]);
    const keys = new Set(s.nodes.map((n) => n.primitive));
    for (const p of ['Image', 'Tag', 'Scrim', 'Surface', 'Button']) expect(keys).toContain(p);
  });
  for (const w of [320, 600]) it(`Modal at ${w}: full-scene Scrim above page, centered Surface above Scrim within maxW`, () => {
    const s = sceneOf(OPEN.replace('$open = false\n', '').replace('Modal("Dlg", $open', 'Modal("Dlg", true'), w);
    expect(sceneProblems(s)).toEqual([]);
    const scrim = s.nodes.find((n) => n.primitive === 'Scrim')!;
    const sheet = s.nodes.find((n) => n.primitive === 'Surface' && n.props.variant === 'modal')!;
    expect(scrim.rect).toEqual({ x: 0, y: 0, w: s.width, h: s.height });
    for (const page of s.nodes.filter((n) => n.props.text === 'page text' || n.label === 'Open')) expect(scrim.z).toBeGreaterThan(page.z);
    expect(sheet.z).toBeGreaterThan(scrim.z);
    expect(sheet.rect.w).toBeLessThanOrEqual(60 * kit.tokens.space);
    expect(sheet.rect.x + sheet.rect.w / 2).toBeCloseTo(s.width / 2, 0);
    expect(sheet.rect.y + sheet.rect.h / 2).toBeCloseTo(s.height / 2, 0);
    expect(sizeOk(s)).toEqual([]);
  });
  const MO = 'mo = Modal("Dlg", true, [TextContent("a"), TextContent("b"), TextContent("c")])\n';
  for (const [name, src] of [['shorter than modal', `root = Stack([TextContent("p"), mo])\n${MO}`], ['empty page', `root = mo\n${MO}`],
    ['long', `root = Stack([${Array.from({ length: 30 }, (_, i) => `TextContent("line ${i}")`).join(', ')}, mo])\n${MO}`]] as const)
    for (const w of [320, 600]) it(`Modal, ${name} page at ${w}: overlay nodes stay inside scene and Surface`, () => {
      const s = sceneOf(src, w);
      expect(sceneProblems(s)).toEqual([]);
      const scrim = s.nodes.find((n) => n.primitive === 'Scrim')!;
      const sheet = s.nodes.find((n) => n.primitive === 'Surface' && n.props.variant === 'modal')!;
      const over = s.nodes.filter((n) => n.z >= 1000 && n !== scrim);
      expect(over.length).toBeGreaterThan(4);
      for (const n of over) {
        expect(n.rect.y, n.key).toBeGreaterThanOrEqual(sheet.rect.y - 0.01);
        expect(n.rect.y + n.rect.h, n.key).toBeLessThanOrEqual(sheet.rect.y + sheet.rect.h + 0.01);
      }
      for (const n of [scrim, ...over]) {
        expect(n.rect.y, n.key).toBeGreaterThanOrEqual(0);
        expect(n.rect.y + n.rect.h, n.key).toBeLessThanOrEqual(s.height + 0.01);
      }
      expect(scrim.rect).toEqual({ x: 0, y: 0, w: s.width, h: s.height });
      if (name === 'long') expect(sheet.rect.y + sheet.rect.h / 2).toBeCloseTo(s.height / 2, 0);
    });
  it('Carousel: frame clips slide to viewport, only one slide visible', () => {
    const s = sceneOf('root = Stack([Carousel([[TextContent("one")], [TextContent("two")]])])', 320);
    const texts = s.nodes.filter((n) => n.primitive === 'Text' && n.props.style !== 'caption');
    expect(texts.map((n) => n.props.text)).toEqual(['one']);
    expect(texts[0]!.clip).toBeDefined();
    expect(texts[0]!.clip!.w).toBe(320);
  });
});

describe('createCore', () => {
  const lay = (c: ReturnType<typeof createCore>, w = 400): Scene => c.layout(w);
  const at = (s: Scene, f: (n: SceneNode) => boolean) => s.nodes.find(f)!;
  const click = (c: ReturnType<typeof createCore>, f: (n: SceneNode) => boolean) => c.dispatch({ type: 'click', key: at(lay(c), f).key });
  const has = (c: ReturnType<typeof createCore>, text: string) => lay(c).nodes.some((n) => n.props.text === text);
  it('Accordion: clicking header opens and closes item', () => {
    const c = createCore();
    c.reset(PROGRAM);
    expect(has(c, 'AAA')).toBe(false);
    click(c, (n) => n.label === 'First');
    expect(has(c, 'AAA')).toBe(true);
    click(c, (n) => n.label === 'First');
    expect(has(c, 'AAA')).toBe(false);
  });
  it('Carousel: navigation buttons clamp at bounds', () => {
    const c = createCore();
    c.reset(PROGRAM);
    const cap = () => lay(c).nodes.find((n) => /^\d \/ \d$/.test(String(n.props.text)))!.props.text;
    click(c, (n) => n.label === '‹');
    expect([cap(), has(c, 'slide one')]).toEqual(['1 / 2', true]);
    click(c, (n) => n.label === '›');
    click(c, (n) => n.label === '›');
    expect([cap(), has(c, 'slide two'), has(c, 'slide one')]).toEqual(['2 / 2', true, false]);
  });
  it('Carousel: selected slide survives forward reference resolution', () => {
    const c = createCore();
    c.push('root = Carousel([[a], [b]])\n');
    click(c, (n) => n.label === '›');
    c.push('b = TextContent("B")\na = TextContent("A")\n');
    c.end();
    expect([has(c, 'B'), has(c, 'A'), lay(c).nodes.some((n) => n.props.text === '2 / 2')]).toEqual([true, false, true]);
  });
  it('Carousel: ref slides keep selection by key when an earlier slide resolves later', () => {
    const c = createCore();
    c.push('root = Carousel([s1, s2, s3])\ns2 = [TextContent("B")]\ns3 = [TextContent("C")]\n');
    click(c, (n) => n.label === '›');
    expect(has(c, 'C')).toBe(true);
    c.push('s1 = [TextContent("A")]\n');
    c.end();
    expect([has(c, 'C'), has(c, 'B'), lay(c).nodes.some((n) => n.props.text === '3 / 3')]).toEqual([true, false, true]);
  });
  it('two Modals with literal true: clicking Scrim closes only its own modal', () => {
    const c = createCore();
    c.reset('root = Stack([TextContent("p"), m1, m2])\nm1 = Modal("One", true, [TextContent("x")])\nm2 = Modal("Two", true, [TextContent("y")])\n');
    expect(lay(c).nodes.filter((n) => n.primitive === 'Scrim')).toHaveLength(2);
    click(c, (n) => n.primitive === 'Scrim' && n.key.startsWith('m1'));
    const left = lay(c).nodes.filter((n) => n.primitive === 'Scrim');
    expect(left.map((n) => n.key.split('/')[0])).toEqual(['m2']);
  });
  describe('ImageGallery: lightbox', () => {
    const G = 'root = Stack([ig])\nig = ImageGallery([{src: "http://x/1.png", alt: "A"}, {src: "http://x/2.png", alt: "B"}])\n';
    const open = () => { const c = createCore(); c.reset(G); c.end(); return c; };
    const big = (c: ReturnType<typeof createCore>) => lay(c).nodes.filter((n) => n.primitive === 'Image' && n.key.includes('scrim'));
    it('clicking an image opens it in a Modal lightbox while gallery cell keys stay stable', () => {
      const c = open();
      const keys = lay(c).nodes.filter((n) => n.primitive === 'Image').map((n) => n.key);
      expect(big(c)).toHaveLength(0);
      click(c, (n) => n.label === 'B');
      expect(big(c).map((n) => n.props.src)).toEqual(['http://x/2.png']);
      expect(lay(c).nodes.filter((n) => n.primitive === 'Surface' && n.props.variant === 'modal')).toHaveLength(1);
      expect(lay(c).nodes.filter((n) => n.primitive === 'Image' && !n.key.includes('scrim')).map((n) => n.key)).toEqual(keys);
    });
    it('Scrim, Close, and Escape (dismiss) close lightbox', () => {
      const c = open();
      for (const close of [() => click(c, (n) => n.primitive === 'Scrim'), () => click(c, (n) => n.label === 'Close'), () => c.dispatch({ type: 'dismiss' })]) {
        click(c, (n) => n.label === 'A');
        expect(big(c)).toHaveLength(1);
        close();
        expect(big(c)).toHaveLength(0);
      }
    });
  });
  it('Modal: after Open/Close, event formState excludes :open for both literal and $open ($state is updated)', () => {
    const run = (prog: string) => {
      const c = createCore(), events: unknown[] = [];
      c.onHostAction((a) => events.push(a.event));
      c.reset(prog);
      return { c, events };
    };
    const lit = run('root = Stack([btn, mo])\nbtn = Button("Go", @ToAssistant("go"))\nmo = Modal("Dlg", true, [TextContent("hi")])\n');
    click(lit.c, (n) => n.label === 'Close');
    click(lit.c, (n) => n.label === 'Go');
    expect(lit.events).toHaveLength(1);
    expect(JSON.stringify(lit.events)).not.toContain(':open');
    const bound = run(OPEN.replace('Button("Open", @Set($open, true))', 'Button("Open", @Set($open, true))\nbtn2 = Button("Go", @ToAssistant("go"))').replace('[btn, mo,', '[btn, btn2, mo,'));
    click(bound.c, (n) => n.label === 'Open');
    click(bound.c, (n) => n.label === 'Close');
    click(bound.c, (n) => n.label === 'Go');
    expect(bound.c.state().$open).toBe(false);
    expect(bound.events).toHaveLength(1);
    expect(JSON.stringify(bound.events)).not.toContain(':open');
  });
  for (const [name, prog] of [['literal', 'root = Stack([TextContent("p"), mo])\nmo = Modal("Dlg", true, [TextContent("hi")])\n'], ['$open', OPEN]] as const)
    it(`Modal (${name}): char-by-char stream has zero stability violations`, () => {
      expect(streamCheck(prog, cut(prog, 1)).viol).toEqual([]);
    });
  it('Modal: Button opens via $open, Scrim and Close close it', () => {
    const c = createCore();
    c.reset(OPEN);
    expect(lay(c).nodes.some((n) => n.primitive === 'Scrim')).toBe(false);
    click(c, (n) => n.label === 'Open');
    expect(c.state().$open).toBe(true);
    expect(lay(c).nodes.some((n) => n.primitive === 'Scrim')).toBe(true);
    click(c, (n) => n.primitive === 'Scrim');
    expect(c.state().$open).toBe(false);
    expect(lay(c).nodes.some((n) => n.primitive === 'Scrim')).toBe(false);
    click(c, (n) => n.label === 'Open');
    click(c, (n) => n.label === 'Close');
    expect(c.state().$open).toBe(false);
  });
});

// ---- char-by-char stream ----
describe('char-by-char stream', () => {
  it('primitive paths never disappear or change primitive; user selection is preserved', () => {
    const rt = createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });
    const { ctx } = fakeCtx({ streaming: true });
    let prev = new Map<string, string>();
    let clickedAcc = false, clickedNext = false;
    for (let i = 1; i <= PROGRAM.length; i++) {
      const { root } = rt.draw(PROGRAM.slice(0, i), true);
      if (!root) continue;
      const n = renderElement(root as El, ctx);
      const cur = new Map(prims(n).map((w) => [w.path, w.node.primitive!]));
      for (const [k, p] of prev) if (p !== 'Ghost') expect(cur.get(k), `${k} @${i}`).toBe(p);
      for (const w of prims(n)) for (const v of Object.values(w.node.props ?? {})) expect(Number.isNaN(v), `${w.path} @${i}`).toBe(false);
      prev = cur;
      const first = walk(n).find((w) => w.node.label === 'First');
      if (!clickedAcc && first?.node.on?.click) { first.node.on.click(); clickedAcc = true; prev = new Map(); } // user action: disappearance is expected, not a violation
      const next = walk(n).find((w) => w.node.label === '›');
      if (!clickedNext && PROGRAM.slice(0, i).includes('c1 = TextContent("slide one")') && next?.node.on?.click && !next.node.props!.disabled) { next.node.on.click(); clickedNext = true; prev = new Map(); }
    }
    expect(clickedAcc && clickedNext).toBe(true);
    const fin = renderElement(rt.draw(PROGRAM, false).root as El, ctx);
    expect(texts(fin)).toContain('AAA');
    expect(texts(fin)).not.toContain('BBB');
    expect(texts(fin)).toContain('slide two');
    rt.dispose();
  });
});

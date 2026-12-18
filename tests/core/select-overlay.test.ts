// Select dropdown is an anchored overlay (VNode.overlay: 'anchor'): below Select rect, matching width, does not shift layout, renders above Modal.
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';

const ITEMS = 'SelectItem("a", "Alpha"), SelectItem("b", "Beta"), SelectItem("c", "Gamma")';
const T = (t: string) => `TextContent("${t}")`;
const run = (program: string, w: number) => {
  const c = createCore();
  c.reset(program);
  expect(c.errors()).toEqual([]);
  const sel = () => c.layout(w).nodes.find((n) => n.primitive === 'Select')!;
  const open = () => c.dispatch({ type: 'click', key: sel().key });
  return { c, w, sel, open, scene: () => c.layout(w) };
};
const menu = (s: Scene) => s.nodes.filter((n) => n.primitive === 'MenuItem');
const below = (s: Scene, text: string) => s.nodes.find((n) => n.props.text === text)!;

describe('Select: anchored overlay', () => {
  const form = `root = Stack([Select("s", [${ITEMS}], "Pick"), ${T('below')}], "column")`;
  it('items sit below Select matching its width without shifting siblings; click selects and closes', () => {
    const t = run(form, 400);
    const before = t.scene(), nb = below(before, 'below').rect, sb = t.sel().rect;
    expect(menu(before)).toEqual([]);
    t.open();
    const s = t.scene(), items = menu(s);
    expect(items.map((n) => n.label)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(items[0]!.rect.y).toBeCloseTo(sb.y + sb.h, 1);
    for (const n of items) { expect(n.rect.x).toBe(sb.x); expect(n.rect.w).toBe(sb.w); }
    expect(items[1]!.rect.y).toBeGreaterThanOrEqual(items[0]!.rect.y + items[0]!.rect.h - 0.01);
    expect(below(s, 'below').rect).toEqual(nb);
    expect(t.sel().rect).toEqual(sb);
    expect(sceneProblems(s)).toEqual([]);
    expect(items.every((n) => n.z > t.sel().z)).toBe(true);
    t.c.dispatch({ type: 'click', key: items[1]!.key });
    expect(t.sel().props.label).toBe('Beta');
    expect(menu(t.scene())).toEqual([]);
  });

  it('item keys stay owner/i:<value>', () => {
    const t = run(form, 400);
    t.open();
    const keys = menu(t.scene()).map((n) => n.key);
    expect(keys.every((k) => /\/i:/.test(k) && k.startsWith(t.sel().key.split('/')[0]!))).toBe(true);
  });

  it('Select near right edge at 320 keeps menu within scene bounds', () => {
    const t = run(`root = Stack([Stack([${T('x')}, Stack([Select("s", [${ITEMS}], "Pick")], "column")], "row", "l")], "column")`, 320);
    t.open();
    const s = t.scene();
    for (const n of menu(s)) { expect(n.rect.x).toBeGreaterThanOrEqual(0); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(320 + 0.01); }
  });

  it('Select at bottom of scene extends scene height to cover menu', () => {
    const t = run(`root = Stack([${T('top')}, Select("s", [${ITEMS}], "Pick")], "column")`, 400);
    const h0 = t.scene().height;
    t.open();
    const s = t.scene(), last = menu(s).at(-1)!;
    expect(s.height).toBeGreaterThan(h0);
    expect(s.height).toBeCloseTo(last.rect.y + last.rect.h, 1);
  });

  it('Select inside Modal renders menu above modal', () => {
    const t = run(`root = Stack([Modal("Dlg", true, [Select("s", [${ITEMS}], "Pick")])])`, 400);
    t.open();
    const s = t.scene(), top = Math.max(...s.nodes.filter((n) => n.primitive !== 'MenuItem').map((n) => n.z));
    expect(menu(s).length).toBe(3);
    expect(Math.min(...menu(s).map((n) => n.z))).toBeGreaterThan(top);
  });

  it('page Select while Modal is open renders menu below Scrim', () => {
    const t = run(`root = Stack([Select("s", [${ITEMS}], "Pick"), Modal("Dlg", true, [${T('body')}])])`, 400);
    t.open();
    const s = t.scene(), scrim = s.nodes.find((n) => n.primitive === 'Scrim')!;
    expect(menu(s).length).toBe(3);
    expect(Math.max(...menu(s).map((n) => n.z))).toBeLessThan(scrim.z);
    expect(Math.min(...menu(s).map((n) => n.z))).toBeGreaterThan(Math.max(...s.nodes.filter((n) => !n.z || n.z < 500).map((n) => n.z)));
  });

  it('Select overflowing row right edge at 320 shifts menu left inside scene bounds', () => {
    const t = run(`root = Stack([${T('A long label that eats the width of the row easily')}, Select("s", [${ITEMS}], "Pick")], "row")`, 320);
    t.open();
    expect(t.sel().rect.x + t.sel().rect.w).toBeGreaterThan(320);
    for (const n of menu(t.scene())) { expect(n.rect.x).toBeGreaterThanOrEqual(0); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(320 + 0.01); }
  });

  it('ancestor clip does not clip the menu', () => {
    const t = run(`root = Carousel([[Select("s", [${ITEMS}], "Pick"), ${T('under')}], [${T('2')}]])`, 400);
    t.open();
    const s = t.scene();
    expect(t.sel().clip).toBeDefined();
    expect(menu(s).length).toBe(3);
    for (const n of menu(s)) expect(n.clip).toBeUndefined();
  });
});

describe('Select: single open menu at a time', () => {
  const two = `root = Stack([Select("a", [${ITEMS}], "A"), Select("b", [${ITEMS}], "B"), Input("n", "name")], "column")`;
  const sels = (s: Scene) => s.nodes.filter((n) => n.primitive === 'Select');
  const clickSel = (t: ReturnType<typeof run>, i: number) => t.c.dispatch({ type: 'click', key: sels(t.scene())[i]!.key });
  it('opening a second Select closes the first; clicking item updates the second', () => {
    const t = run(two, 400);
    clickSel(t, 0);
    expect(sels(t.scene())[0]!.props.open).toBe(true);
    clickSel(t, 1);
    const s = t.scene();
    expect(sels(s).map((n) => n.props.open)).toEqual([false, true]);
    expect(menu(s)).toHaveLength(3);
    t.c.dispatch({ type: 'click', key: menu(s)[1]!.key });
    expect(sels(t.scene()).map((n) => n.props.label)).toEqual(['A', 'Beta']);
    expect(menu(t.scene())).toEqual([]);
  });
  it('clicking or focusing another node closes menu; own trigger/items keep it open until selection', () => {
    const t = run(two, 400);
    clickSel(t, 0);
    t.c.dispatch({ type: 'focus', key: sels(t.scene())[0]!.key });
    expect(sels(t.scene())[0]!.props.open).toBe(true);
    t.c.dispatch({ type: 'focus', key: t.scene().nodes.find((n) => n.primitive === 'Input')!.key });
    expect(sels(t.scene())[0]!.props.open).toBe(false);
    clickSel(t, 0);
    t.c.dispatch({ type: 'click', key: t.scene().nodes.find((n) => n.primitive === 'Input')!.key });
    expect(menu(t.scene())).toEqual([]);
  });
  it('dismiss (outside click, Escape) closes open menu without changing value', () => {
    const t = run(two, 400);
    clickSel(t, 1);
    expect(menu(t.scene())).toHaveLength(3); // host renders between events: closeMenus inspects the latest layout
    t.c.dispatch({ type: 'dismiss' });
    expect(sels(t.scene()).map((n) => [n.props.open, n.props.label])).toEqual([[false, 'A'], [false, 'B']]);
    expect(menu(t.scene())).toEqual([]);
    t.c.dispatch({ type: 'dismiss' });
    expect(sels(t.scene()).map((n) => n.props.open)).toEqual([false, false]);
  });
  it('focusing an item in its own menu (host pointerdown) keeps menu open so click selects it', () => {
    const t = run(two, 400);
    clickSel(t, 0);
    const item = menu(t.scene())[0]!;
    t.c.dispatch({ type: 'focus', key: item.key });
    expect(sels(t.scene())[0]!.props.open).toBe(true);
    t.c.dispatch({ type: 'click', key: menu(t.scene())[0]!.key });
    expect(sels(t.scene())[0]!.props.label).toBe(item.label);
  });
});

describe('Select inside @Each: opens only clicked instance', () => {
  it('only the clicked copy opens', () => {
    const c = createCore();
    c.reset(`rows = ["x", "y"]\nroot = Stack(@Each(rows, "r", Select("s", [${ITEMS}], "Pick")), "column")`);
    expect(c.errors()).toEqual([]);
    const sels = () => c.layout(400).nodes.filter((n) => n.primitive === 'Select');
    expect(sels()).toHaveLength(2);
    c.dispatch({ type: 'click', key: sels()[1]!.key });
    expect(sels().map((n) => n.props.open)).toEqual([false, true]);
    expect(menu(c.layout(400))).toHaveLength(3);
    c.dispatch({ type: 'click', key: sels()[0]!.key });
    expect(sels().map((n) => n.props.open)).toEqual([true, false]);
  });
});

describe('ctx.local on repeated instances: keyed by parent instance path', () => {
  const nexts = (c: ReturnType<typeof createCore>) => c.layout(400).nodes.filter((n) => n.label === '›');
  const caps = (c: ReturnType<typeof createCore>) => c.layout(400).nodes.filter((n) => /^\d+ \/ \d+$/.test(String(n.props.text))).map((n) => `${n.key}=${n.props.text}`);
  it('nested Carousel inside @Each: clicking outer first copy leaves inner second copy untouched', () => {
    const c = createCore();
    c.reset('root = Stack(@Each(["x", "y"], "r", Card([Carousel([[Carousel([[TextContent("a")], [TextContent("b")]])], [TextContent("end")]])])))');
    expect(c.errors()).toEqual([]);
    c.dispatch({ type: 'click', key: nexts(c)[2]!.key }); // inner of second copy: 2 / 2
    const inner2 = caps(c).filter((x) => x.startsWith('root.2/bar/caption#2'));
    expect(inner2).toEqual(['root.2/bar/caption#2=2 / 2']);
    c.dispatch({ type: 'click', key: nexts(c)[1]!.key }); // outer of first copy
    expect(caps(c).map((x) => x.split('=')[1]).sort()).toEqual(['1 / 2', '2 / 2', '2 / 2']); // outer 1: 2/2, outer 2: 1/2, inner 2: 2/2
  });
  it('patching unrelated sibling preserves Carousel state in b', () => {
    const c = createCore();
    c.reset('root = Stack([a, b])\na = Stack([s])\nb = Stack([s])\ns = Carousel([[TextContent("1")], [TextContent("2")], [TextContent("3")]])\n');
    expect(nexts(c)).toHaveLength(2);
    c.dispatch({ type: 'click', key: nexts(c)[1]!.key });
    c.dispatch({ type: 'click', key: nexts(c)[1]!.key });
    expect(caps(c).map((x) => x.split('=')[1])).toEqual(['1 / 3', '3 / 3']);
    c.applyPatch('a = Stack([TextContent("no")])\n', true);
    expect(caps(c).map((x) => x.split('=')[1])).toEqual(['3 / 3']);
  });
});

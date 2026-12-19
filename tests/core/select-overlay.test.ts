// openui_rive-egl.29: меню Select — якорный overlay (VNode.overlay: 'anchor'): под rect Select, шириной с него, форму не сдвигает, выше Modal.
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

describe('Select: якорный overlay', () => {
  const form = `root = Stack([Select("s", [${ITEMS}], "Pick"), ${T('below')}], "column")`;
  it('пункты под rect Select, шириной с него; сосед ниже не сдвинулся; клик выбирает и закрывает', () => {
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

  it('ключи пунктов прежние: owner/i:<value>', () => {
    const t = run(form, 400);
    t.open();
    const keys = menu(t.scene()).map((n) => n.key);
    expect(keys.every((k) => /\/i:/.test(k) && k.startsWith(t.sel().key.split('/')[0]!))).toBe(true);
  });

  it('Select у правого края на 320: меню в пределах сцены', () => {
    const t = run(`root = Stack([Stack([${T('x')}, Stack([Select("s", [${ITEMS}], "Pick")], "column")], "row", "l")], "column")`, 320);
    t.open();
    const s = t.scene();
    for (const n of menu(s)) { expect(n.rect.x).toBeGreaterThanOrEqual(0); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(320 + 0.01); }
  });

  it('Select внизу сцены: сцена удлиняется до низа меню', () => {
    const t = run(`root = Stack([${T('top')}, Select("s", [${ITEMS}], "Pick")], "column")`, 400);
    const h0 = t.scene().height;
    t.open();
    const s = t.scene(), last = menu(s).at(-1)!;
    expect(s.height).toBeGreaterThan(h0);
    expect(s.height).toBeCloseTo(last.rect.y + last.rect.h, 1);
  });

  it('Select в Modal: меню выше модалки', () => {
    const t = run(`root = Stack([Modal("Dlg", true, [Select("s", [${ITEMS}], "Pick")])])`, 400);
    t.open();
    const s = t.scene(), top = Math.max(...s.nodes.filter((n) => n.primitive !== 'MenuItem').map((n) => n.z));
    expect(menu(s).length).toBe(3);
    expect(Math.min(...menu(s).map((n) => n.z))).toBeGreaterThan(top);
  });

  it('Select на странице при открытой Modal: меню ниже Scrim', () => {
    const t = run(`root = Stack([Select("s", [${ITEMS}], "Pick"), Modal("Dlg", true, [${T('body')}])])`, 400);
    t.open();
    const s = t.scene(), scrim = s.nodes.find((n) => n.primitive === 'Scrim')!;
    expect(menu(s).length).toBe(3);
    expect(Math.max(...menu(s).map((n) => n.z))).toBeLessThan(scrim.z);
    expect(Math.min(...menu(s).map((n) => n.z))).toBeGreaterThan(Math.max(...s.nodes.filter((n) => !n.z || n.z < 500).map((n) => n.z)));
  });

  it('Select вылез за правый край ряда на 320: меню сдвинуто влево, в пределах сцены', () => {
    const t = run(`root = Stack([${T('A long label that eats the width of the row easily')}, Select("s", [${ITEMS}], "Pick")], "row")`, 320);
    t.open();
    expect(t.sel().rect.x + t.sel().rect.w).toBeGreaterThan(320);
    for (const n of menu(t.scene())) { expect(n.rect.x).toBeGreaterThanOrEqual(0); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(320 + 0.01); }
  });

  it('clip предков не действует на меню', () => {
    const t = run(`root = Carousel([[Select("s", [${ITEMS}], "Pick"), ${T('under')}], [${T('2')}]])`, 400);
    t.open();
    const s = t.scene();
    expect(t.sel().clip).toBeDefined();
    expect(menu(s).length).toBe(3);
    for (const n of menu(s)) expect(n.clip).toBeUndefined();
  });
});

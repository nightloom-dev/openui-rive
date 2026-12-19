// openui_rive-b49.7: inline-Markdown — жирный, код и ссылки различимы, ссылка кликабельна.
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { cut, streamCheck } from './ac4';

const prog = (text: string) => `root = TextContent(${JSON.stringify(text)})\n`;
const open = (text: string, w = 400) => {
  const c = createCore({ ghosts: false });
  c.reset(prog(text));
  c.end();
  return { c, scene: c.layout(w) };
};
const bottom = (s: Scene) => Math.max(...s.nodes.map((n) => n.rect.y + n.rect.h));
const texts = (s: Scene) => s.nodes.filter((n) => n.primitive === 'Text');
const by = (s: Scene, t: string) => texts(s).find((n) => n.props?.text === t)!;

describe('inline-разметка в TextContent', () => {
  const src = 'plain **bold** and `code` and [docs](https://e.x/d) end';
  it('сегменты различимы по style/tone', () => {
    const { scene } = open(src);
    expect(by(scene, 'bold').props).toMatchObject({ style: 'label', tone: 'neutral' });
    expect(by(scene, 'code').props).toMatchObject({ style: 'code' });
    expect(by(scene, 'docs').props).toMatchObject({ style: 'body', tone: 'accent' });
    expect(by(scene, 'plain ').props).toMatchObject({ style: 'body', tone: 'neutral' });
  });
  it('ссылка кликается и отдаёт OpenUrl', () => {
    const { c, scene } = open(src);
    const got: unknown[] = [];
    c.onHostAction((a) => got.push([a.action, a.args]));
    const link = by(scene, 'docs');
    expect(link.role).toBe('button');
    expect(link.label).toBe('docs');
    c.dispatch({ type: 'click', key: link.key });
    expect(got).toEqual([['OpenUrl', ['https://e.x/d']]]);
  });
  it('javascript: и data: не кликабельны, рисуются текстом', () => {
    for (const u of ['javascript:alert(1)', 'data:text/html,x']) {
      const { scene } = open(`a [bad](${u}) b`);
      expect(scene.nodes.some((n) => n.role === 'button')).toBe(false);
      expect(texts(scene).map((n) => n.props?.text).join('')).toBe('a bad b');
    }
  });
  it('без разметки — один узел Text', () => {
    const { scene } = open('just a plain paragraph');
    expect(texts(scene)).toHaveLength(1);
    expect(texts(scene)[0]!.key).toBe('root/0');
  });
  it('жирный в заголовке и в списке', () => {
    const { scene } = open('# Head **x**\n\n- one `c`\n- two');
    expect(by(scene, 'x').props).toMatchObject({ style: 'h1' });
    expect(by(scene, 'c').props).toMatchObject({ style: 'code' });
    expect(texts(scene).map((n) => n.props?.text).join('|')).toBe('Head |x|• one |c|• two');
  });
  it.each([320, 720])('раскладка на ширине %i: узлы внутри', (w) => {
    const long = `${'word '.repeat(40)}**bold** and [a link](https://e.x) ${'tail '.repeat(30)}\`code\``;
    const { scene } = open(long, w);
    expect(sceneProblems(scene)).toEqual([]);
    for (const n of scene.nodes) if (n.primitive) expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w + 0.5);
  });
});

describe('стрим inline-разметки', () => {
  const full = prog('Intro **bold text** then `inline code` and [the docs](https://e.x/docs) done.\n\n- item **b**\n');
  for (const ghosts of [true, false]) for (const n of [1, 7]) {
    it(`ghosts:${ghosts}, по ${n}: AC-4 без нарушений`, () => {
      const r = streamCheck(full, cut(full, n), { ghosts });
      expect(r.viol).toEqual([]);
      expect(JSON.stringify(r.final)).toBe(JSON.stringify(r.ref));
    });
  }
});

describe('перенос по словам через сегменты', () => {
  const probe = 'Revenue grew **12%** compared to the last quarter, driven by the new `enterprise` plan and a [pricing update](https://e.x/p) that shipped in March. Churn stayed flat.';
  const flatText = 'Revenue grew 12% compared to the last quarter, driven by the new enterprise plan and a pricing update that shipped in March. Churn stayed flat.';
  it('строк столько же, сколько у плоского текста; строка заполнена; части не перекрываются', () => {
    const rich = open(probe).scene, flat = open(flatText).scene;
    expect(bottom(rich)).toBeLessThanOrEqual(bottom(flat) + 22.4 + 0.5);
    const parts = texts(rich);
    const lines = new Map<number, typeof parts>();
    for (const n of parts) lines.set(n.rect.y, [...(lines.get(n.rect.y) ?? []), n]);
    const ys = [...lines.keys()].sort((a, b) => a - b);
    const first = lines.get(ys[0]!)!;
    expect(Math.max(...first.map((n) => n.rect.x + n.rect.w))).toBeGreaterThan(300);
    for (const l of lines.values()) {
      l.sort((a, b) => a.rect.x - b.rect.x);
      l.forEach((n, i) => {
        if (i) expect(n.rect.x).toBeGreaterThanOrEqual(l[i - 1]!.rect.x + l[i - 1]!.rect.w - 0.5);
        expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(400.5);
        if (i === 0) expect(String(n.props?.text)).not.toMatch(/^\s/);
      });
    }
  });
  it.each([320, 400, 720])('ширина %i: sceneProblems пуст', (w) => {
    expect(sceneProblems(open(probe, w).scene)).toEqual([]);
  });
  it('ссылка, разбитая переносом: обе части кликаются и дают OpenUrl', () => {
    const { c, scene } = open('start of the text [a rather long link label here](https://e.x/p) end', 150);
    const btn = scene.nodes.filter((n) => n.role === 'button');
    expect(btn.length).toBeGreaterThan(1);
    const got: unknown[] = [];
    c.onHostAction((a) => got.push(a.args));
    for (const b of btn) c.dispatch({ type: 'click', key: b.key });
    expect(got).toEqual(btn.map(() => ['https://e.x/p']));
  });
  const grow = prog('Some leading words here and there to fill **bold word grows** across the line boundary `code` [link](https://e.x/z) end.\n');
  for (const w of [400, 720]) for (const ghosts of [true, false]) for (const n of [1, 7]) {
    it(`стрим w${w} ghosts:${ghosts} по ${n}`, () => {
      const nested = 'root = Stack([t, u])\nt = TextContent("http://x and **b** [l](https://e.x/z)")\nu = TextContent("a/b")\n';
      for (const p of [prog(probe), grow, nested]) {
        const r = streamCheck(p, cut(p, n), { ghosts, width: w });
        expect(r.viol).toEqual([]);
        expect(JSON.stringify(r.final)).toBe(JSON.stringify(r.ref));
      }
    });
  }
});

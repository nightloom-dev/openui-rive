// openui_rive-b49.7: inline-Markdown — жирный, код и ссылки различимы, ссылка кликабельна.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit';
import { cut, streamCheck } from './ac4';

const metrics = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../kits/editorial.metrics.json'), 'utf8'));
const editorial = { tokens: stubKit().tokens, measure: createMeasure(metrics) };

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
    expect(by(scene, 'plain').props).toMatchObject({ style: 'body', tone: 'neutral' });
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
    expect(texts(scene).map((n) => n.props?.text).join('|')).toBe('Head|x|• one|c|• two');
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
  // голый URL: GFM-автоссылка отщепляет хвостовую точку в свой сегмент, на следующем символе он исчез бы
  for (const text of ['visit https://e.x/docs now **ok**', 'see http://www.ex.com. ok **b**', 'go www.ex.org, then **b**', 'end https://e.x.'])
    for (const ghosts of [true, false]) it(`голый URL «${text}», ghosts:${ghosts}: AC-4, финальная пунктуация на месте`, () => {
      const p = prog(text), r = streamCheck(p, cut(p, 1), { ghosts, width: 120 });
      expect(r.viol).toEqual([]);
      expect(JSON.stringify(r.final)).toBe(JSON.stringify(r.ref));
    });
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

describe('настоящий кит (editorial): части без пробелов по краям, зазор = пробел', () => {
  const texts2 = (md: string, w: number, kit?: typeof editorial) => {
    const c = createCore({ ghosts: false });
    if (kit) c.setKit(kit);
    c.reset(prog(md));
    c.end();
    return c.layout(w);
  };
  const md = 'A paragraph with a **bold phrase** and `some code` then a [link here](https://e.x/p) and a long tail of plain words that wraps over lines. **Bold** start.';
  it.each([240, 320, 400, 720])('w%i: текст части влезает в rect, края без пробелов, строк как у плоского', (w) => {
    const sc = texts2(md, w, editorial), parts = texts(sc);
    for (const n of parts) {
      const t = String(n.props?.text), st = String(n.props?.style);
      expect(t).toBe(t.trim());
      expect(t).not.toBe('');
      expect(editorial.measure(st, t, Infinity).w).toBeLessThanOrEqual(n.rect.w + 0.01);
      expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w + 0.5);
    }
    const lm = md.replace(/\*\*|`/g, ''), flat = texts2(lm.replace(/\[|\]\(.*?\)/g, ''), w, editorial);
    // тот же текст, но стили только body (ссылка): ширины слов те же, строк столько же
    const sameStyle = texts2(lm, w, editorial);
    const line = editorial.measure('body', 'x', Infinity).h, flatRows = Math.round(bottom(flat) / line), ys = new Set(texts(sameStyle).map((n) => n.rect.y));
    expect(Math.abs(ys.size - flatRows)).toBeLessThanOrEqual(1);
  });
  it('зазор между plain и bold ≈ ширине пробела', () => {
    const sc = texts2('plain **bold** end', 720, editorial), a = by(sc, 'plain'), b = by(sc, 'bold');
    const sp = editorial.measure('body', 'x x', Infinity).w - editorial.measure('body', 'xx', Infinity).w;
    expect(b.rect.x - (a.rect.x + a.rect.w)).toBeCloseTo(sp, 1);
  });
  it('мягкий перенос на границе сегментов: часть новой строки не начинается с пробела, пустых частей нет', () => {
    for (let w = 100; w <= 400; w += 7) {
      const sc = texts2('aaaa **bbbb** cccc dddd **eeee** ffff gggg **hhhh** iiii', w);
      for (const n of texts(sc)) {
        expect(String(n.props?.text)).toBe(String(n.props?.text).trim());
        expect(n.rect.w).toBeGreaterThan(0);
        expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w + 0.5);
      }
    }
  });
  it('нет пустых частей на тексте с соседней разметкой', () => {
    for (const w of [240, 320, 720, 1280]) for (const k of [undefined, editorial]) {
      const sc = texts2('Two **bold** **words** adjacent and **more**, **and** then supercalifragilisticexpialidocious tail', w, k);
      for (const n of texts(sc)) { expect(n.props?.text).not.toBe(''); expect(n.rect.w).toBeGreaterThan(0); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w + 0.5); }
    }
  });
  it('абзац с разметкой центрируется и не отжимает кнопку, как без разметки', () => {
    const run = (t: string) => {
      const c = createCore({ ghosts: false });
      c.reset(`root = Stack([t], "column", "m", "center")\nt = TextContent(${JSON.stringify(t)})\n`);
      c.end();
      const a = texts(c.layout(400))[0]!.rect.x;
      c.reset(`root = Stack([t, b], "row")\nt = TextContent(${JSON.stringify(t)})\nb = Button("Go", "primary")\n`);
      c.end();
      return [a, c.layout(400).nodes.find((n) => n.role === 'button' && n.label === 'Go')!.rect.x];
    };
    const [a1, b1] = run('short [bold](https://e.x/b) text'), [a0, b0] = run('short bold text');
    expect(Math.abs(a1! - a0!)).toBeLessThanOrEqual(1);
    expect(Math.abs(b1! - b0!)).toBeLessThanOrEqual(1);
  });
  it('строка не ниже самого высокого стиля: нет скачка вверх в стриме (K2)', () => {
    for (const p of ['**Bold** start of a paragraph that is long enough to wrap onto more lines than one', 'This paragraph ends with a long tail of words **highlighted in bold at the very end**', 'Short `c` then **bolder words that go on** and on `code` and **again bold words here** that keep going and going']) {
      const prg = prog(p);
      for (const w of [240, 320, 400, 560]) {
        const r = streamCheck(prg, cut(prg, 1), { width: w, ghosts: false, afterPush: (c) => { c.setKit(editorial); } });
        expect(r.maxUp).toBe(0);
      }
    }
  });
  it('строка из одних bold/code частей не ниже строки body', () => {
    const sc = texts2('x **bold words that fill several whole lines of this narrow paragraph on their own** y', 150, editorial);
    const ys = [...new Set(texts(sc).map((n) => n.rect.y))].sort((a, b) => a - b);
    expect(ys.length).toBeGreaterThan(2);
    const body = editorial.measure('body', ' ', Infinity).h;
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(body - 0.01);
  });
  it('списки с жирным: AC-4 на настоящем ките, ghosts true/false', () => {
    for (const p of [
      '1. **Step one**: install the package and configure the environment variables\n2. **Step two**: run the migrations\n3. **Step three**: start the server',
      '- **Alpha**: first point that is long enough to wrap on narrow screens\n- **Beta**: second\n- **Gamma**: third',
    ]) for (const ghosts of [true, false]) for (const n of [1, 3, 7]) for (const width of [320, 400, 720]) {
      const prg = prog(p);
      expect(streamCheck(prg, cut(prg, n), { ghosts, width }).viol).toEqual([]);
    }
  }, 120_000);
});

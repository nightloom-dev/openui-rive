// Inline Markdown: bold, code, and links have distinct styles, and links are clickable.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit';
import { cut, streamCheck } from './ac4';

const metrics = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../kits/blueprint.metrics.json'), 'utf8'));
const blueprint = { tokens: stubKit().tokens, measure: createMeasure(metrics) };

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

describe('inline formatting in TextContent', () => {
  const src = 'plain **bold** and `code` and [docs](https://e.x/d) end';
  it('segments differ by style and tone', () => {
    const { scene } = open(src);
    expect(by(scene, 'bold').props).toMatchObject({ style: 'label', tone: 'neutral' });
    expect(by(scene, 'code').props).toMatchObject({ style: 'code' });
    expect(by(scene, 'docs').props).toMatchObject({ style: 'body', tone: 'accent' });
    expect(by(scene, 'plain').props).toMatchObject({ style: 'body', tone: 'neutral' });
  });
  it('link is clickable and emits OpenUrl', () => {
    const { c, scene } = open(src);
    const got: unknown[] = [];
    c.onHostAction((a) => got.push([a.action, a.args]));
    const link = by(scene, 'docs');
    expect(link.role).toBe('button');
    expect(link.label).toBe('docs');
    c.dispatch({ type: 'click', key: link.key });
    expect(got).toEqual([['OpenUrl', ['https://e.x/d']]]);
  });
  it('javascript: and data: URLs are not clickable and render as plain text', () => {
    for (const u of ['javascript:alert(1)', 'data:text/html,x']) {
      const { scene } = open(`a [bad](${u}) b`);
      expect(scene.nodes.some((n) => n.role === 'button')).toBe(false);
      expect(texts(scene).map((n) => n.props?.text).join('')).toBe('a bad b');
    }
  });
  it('plain text without formatting renders as a single Text node', () => {
    const { scene } = open('just a plain paragraph');
    expect(texts(scene)).toHaveLength(1);
    expect(texts(scene)[0]!.key).toBe('root/0');
  });
  it('bold inside heading and list items', () => {
    const { scene } = open('# Head **x**\n\n- one `c`\n- two');
    expect(by(scene, 'x').props).toMatchObject({ style: 'h1' });
    expect(by(scene, 'c').props).toMatchObject({ style: 'code' });
    expect(texts(scene).map((n) => n.props?.text).join('|')).toBe('Head|x|• one|c|• two');
  });
  it.each([320, 720])('layout at width %i keeps all nodes inside bounds', (w) => {
    const long = `${'word '.repeat(40)}**bold** and [a link](https://e.x) ${'tail '.repeat(30)}\`code\``;
    const { scene } = open(long, w);
    expect(sceneProblems(scene)).toEqual([]);
    for (const n of scene.nodes) if (n.primitive) expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w + 0.5);
  });
});

describe('streaming inline formatting', () => {
  const full = prog('Intro **bold text** then `inline code` and [the docs](https://e.x/docs) done.\n\n- item **b**\n');
  for (const ghosts of [true, false]) for (const n of [1, 7]) {
    it(`ghosts:${ghosts}, chunks of ${n}: 0 stability violations`, () => {
      const r = streamCheck(full, cut(full, n), { ghosts });
      expect(r.viol).toEqual([]);
      expect(JSON.stringify(r.final)).toBe(JSON.stringify(r.ref));
    });
  }
  // bare URL: GFM autolink splits trailing punctuation into a separate segment that must not vanish on next char
  for (const text of ['visit https://e.x/docs now **ok**', 'see http://www.ex.com. ok **b**', 'go www.ex.org, then **b**', 'end https://e.x.'])
    for (const ghosts of [true, false]) it(`bare URL "${text}", ghosts:${ghosts}: stream-stable with trailing punctuation intact`, () => {
      const p = prog(text), r = streamCheck(p, cut(p, 1), { ghosts, width: 120 });
      expect(r.viol).toEqual([]);
      expect(JSON.stringify(r.final)).toBe(JSON.stringify(r.ref));
    });
});

describe('word wrapping across inline segments', () => {
  const probe = 'Revenue grew **12%** compared to the last quarter, driven by the new `enterprise` plan and a [pricing update](https://e.x/p) that shipped in March. Churn stayed flat.';
  const flatText = 'Revenue grew 12% compared to the last quarter, driven by the new enterprise plan and a pricing update that shipped in March. Churn stayed flat.';
  it('line count matches plain text; lines fill width without overlapping parts', () => {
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
  it.each([320, 400, 720])('width %i: sceneProblems is empty', (w) => {
    expect(sceneProblems(open(probe, w).scene)).toEqual([]);
  });
  it('wrapped link: all parts are clickable and emit OpenUrl', () => {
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
    it(`stream w${w} ghosts:${ghosts} chunk ${n}`, () => {
      const nested = 'root = Stack([t, u])\nt = TextContent("http://x and **b** [l](https://e.x/z)")\nu = TextContent("a/b")\n';
      for (const p of [prog(probe), grow, nested]) {
        const r = streamCheck(p, cut(p, n), { ghosts, width: w });
        expect(r.viol).toEqual([]);
        expect(JSON.stringify(r.final)).toBe(JSON.stringify(r.ref));
      }
    });
  }
});

describe('real kit metrics (blueprint): parts trimmed at edges, gap equals space width', () => {
  const texts2 = (md: string, w: number, kit?: typeof blueprint) => {
    const c = createCore({ ghosts: false });
    if (kit) c.setKit(kit);
    c.reset(prog(md));
    c.end();
    return c.layout(w);
  };
  const md = 'A paragraph with a **bold phrase** and `some code` then a [link here](https://e.x/p) and a long tail of plain words that wraps over lines. **Bold** start.';
  it.each([240, 320, 400, 720])('w%i: part text fits rect, edges trimmed, line count matches plain text', (w) => {
    const sc = texts2(md, w, blueprint), parts = texts(sc);
    for (const n of parts) {
      const t = String(n.props?.text), st = String(n.props?.style);
      expect(t).toBe(t.trim());
      expect(t).not.toBe('');
      expect(blueprint.measure(st, t, Infinity).w).toBeLessThanOrEqual(n.rect.w + 0.01);
      expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w + 0.5);
    }
    const lm = md.replace(/\*\*|`/g, ''), flat = texts2(lm.replace(/\[|\]\(.*?\)/g, ''), w, blueprint);
    // same text using body style only (link): identical word widths and line count
    const sameStyle = texts2(lm, w, blueprint);
    const line = blueprint.measure('body', 'x', Infinity).h, flatRows = Math.round(bottom(flat) / line), ys = new Set(texts(sameStyle).map((n) => n.rect.y));
    expect(Math.abs(ys.size - flatRows)).toBeLessThanOrEqual(1);
  });
  it('gap between plain and bold approximates space width', () => {
    const sc = texts2('plain **bold** end', 720, blueprint), a = by(sc, 'plain'), b = by(sc, 'bold');
    const sp = blueprint.measure('body', 'x x', Infinity).w - blueprint.measure('body', 'xx', Infinity).w;
    expect(b.rect.x - (a.rect.x + a.rect.w)).toBeCloseTo(sp, 1);
  });
  it('soft wrap at segment boundary: wrapped line does not start with whitespace and has no empty parts', () => {
    for (let w = 100; w <= 400; w += 7) {
      const sc = texts2('aaaa **bbbb** cccc dddd **eeee** ffff gggg **hhhh** iiii', w);
      for (const n of texts(sc)) {
        expect(String(n.props?.text)).toBe(String(n.props?.text).trim());
        expect(n.rect.w).toBeGreaterThan(0);
        expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w + 0.5);
      }
    }
  });
  it('no empty parts with adjacent formatted segments', () => {
    for (const w of [240, 320, 720, 1280]) for (const k of [undefined, blueprint]) {
      const sc = texts2('Two **bold** **words** adjacent and **more**, **and** then supercalifragilisticexpialidocious tail', w, k);
      for (const n of texts(sc)) { expect(n.props?.text).not.toBe(''); expect(n.rect.w).toBeGreaterThan(0); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(w + 0.5); }
    }
  });
  it('formatted paragraph centers and aligns beside a Button just like plain text', () => {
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
  it('line height respects tallest inline style with no upward jump during streaming', () => {
    for (const p of ['**Bold** start of a paragraph that is long enough to wrap onto more lines than one', 'This paragraph ends with a long tail of words **highlighted in bold at the very end**', 'Short `c` then **bolder words that go on** and on `code` and **again bold words here** that keep going and going']) {
      const prg = prog(p);
      for (const w of [240, 320, 400, 560]) {
        const r = streamCheck(prg, cut(prg, 1), { width: w, ghosts: false, afterPush: (c) => { c.setKit(blueprint); } });
        expect(r.maxUp).toBe(0);
      }
    }
  });
  it('line of bold/code parts only is no shorter than a body line', () => {
    const sc = texts2('x **bold words that fill several whole lines of this narrow paragraph on their own** y', 150, blueprint);
    const ys = [...new Set(texts(sc).map((n) => n.rect.y))].sort((a, b) => a - b);
    expect(ys.length).toBeGreaterThan(2);
    const body = blueprint.measure('body', ' ', Infinity).h;
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(body - 0.01);
  });
  it('lists with bold formatting stay stream-stable on real kit, ghosts true/false', () => {
    for (const p of [
      '1. **Step one**: install the package and configure the environment variables\n2. **Step two**: run the migrations\n3. **Step three**: start the server',
      '- **Alpha**: first point that is long enough to wrap on narrow screens\n- **Beta**: second\n- **Gamma**: third',
    ]) for (const ghosts of [true, false]) for (const n of [1, 3, 7]) for (const width of [320, 400, 720]) {
      const prg = prog(p);
      expect(streamCheck(prg, cut(prg, n), { ghosts, width }).viol).toEqual([]);
    }
  }, 120_000);
});

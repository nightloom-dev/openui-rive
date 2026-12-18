import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Kit, Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/kit-stub';

const LIB = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../conformance/fixtures/1.0/library.json'), 'utf8'));
const KITS = path.resolve(import.meta.dirname, '../../kits');
const metrics = (kit: string) => JSON.parse(fs.readFileSync(path.join(KITS, `${kit}.metrics.json`), 'utf8')) as { styles: Record<string, { size: number; lineHeight: number }> };

/** Spy kit recording measure calls: height from metrics.json style lineHeight (including Number), width 0.55 * size per char. */
const NUM = metrics('blueprint').styles.Number!;
function spyKit(): { kit: Kit; calls: [string, string][] } {
  const calls: [string, string][] = [];
  const st = metrics('blueprint').styles;
  const stub = stubKit();
  return { calls, kit: { tokens: stub.tokens, measure(style, text, maxWidth) {
    calls.push([style, text]);
    const s = st[style] ?? st.body!;
    const total = text.length * s.size * 0.55;
    return { w: Math.min(total, maxWidth), h: s.lineHeight * (total > maxWidth ? 2 : 1) };
  } } };
}

const run = (program: string, width: number, kit?: Kit, opts: object = {}) => {
  const c = createCore({ ghosts: false, ...opts });
  if (kit) c.setKit(kit);
  c.reset(program);
  return c.layout(width);
};
const nums = (s: Scene) => s.nodes.filter((n) => n.primitive === 'Number');
const card = (v: string, sub = '"lbl"') => `Text("number", "${v}", ${sub})`;
const grid = (vals: string[]) => `root = Stack([${vals.map((v) => `Card([${card(v)}])`).join(', ')}], "row", "m", "start", "start", true)\n`;
const hit = (a: Scene['nodes'][number], b: Scene['nodes'][number]) =>
  a.rect.x < b.rect.x + b.rect.w && b.rect.x < a.rect.x + a.rect.w && a.rect.y < b.rect.y + b.rect.h && b.rect.y < a.rect.y + a.rect.h;

describe('Number measured with kit Number style', () => {
  it('(a, b) measure receives Number style and formatted string; height equals style lineHeight', () => {
    const { kit, calls } = spyKit();
    const n = nums(run('root = Text("number", "$1,234.50%")\n', 400, kit))[0]!;
    expect(calls.filter(([, t]) => t.includes('1234'))).toEqual([['Number', '$1234.50%']]); // kit renders without thousands separators
    expect(n.props).toMatchObject({ value: 1234.5, prefix: '$', suffix: '%', decimals: 2 });
    expect(n.rect.h).toBe(NUM.lineHeight);
    expect(n.rect.w).toBeGreaterThanOrEqual('$1234.50%'.length * NUM.size * 0.55 - 1e-6);
    const c2 = spyKit(); run('root = Text("number", "$1,000%")\n', 400, c2.kit);
    expect(c2.calls).toEqual([['Number', '$1000%']]);
    expect(nums(run('root = Text("number", "12")\n', 400))[0]!.rect.h).toBeCloseTo(32 * 1.4);
  });

  it('(d) plain Text continues measuring as before', () => {
    const { kit, calls } = spyKit();
    run('root = Text("text", "hello")\n', 400, kit);
    expect(calls.map(([s]) => s)).toEqual(['body']);
  });

  it('(c) 2-4 card grid: Number fits inside card, stays single-line, never overlaps caption', () => {
    for (const w of [320, 600, 1024]) for (const vals of [['0', '1,234,567.89'], ['$5', '42%', '1,234,567.89', '$99,999,999.99%']]) {
      const s = run(grid(vals), w, spyKit().kit);
      const cards = s.nodes.filter((n) => n.primitive === 'Surface');
      for (const n of s.nodes) expect(n.rect.x + n.rect.w, `${w} ${vals}`).toBeLessThanOrEqual(w + 1e-6);
      for (const n of nums(s)) {
        const p = cards.filter((c) => c.rect.x <= n.rect.x && n.rect.x + n.rect.w <= c.rect.x + c.rect.w + 1e-6);
        expect(p.length, `${w} ${vals}`).toBeGreaterThan(0);
        expect(n.rect.h).toBe(NUM.lineHeight);
        for (const o of s.nodes.filter((o) => o !== n && o.primitive === 'Text')) expect(hit(n, o)).toBe(false);
      }
    }
  });

  it('(c) long number in narrow card stays single-line within card width', () => {
    const v = '$99,999,999.99%', text = `root = Stack([Card([${card(v)}]), Card([${card(v)}])], "column")\n`;
    for (const kit of [spyKit().kit, undefined]) {
      const s = run(text, 200, kit);
      for (const n of nums(s)) { expect(n.rect.h).toBeLessThanOrEqual(kit ? NUM.lineHeight : 44.8 + 1e-6); expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(200 - 16 + 1e-6); }
      expect(nums(s)).toHaveLength(2);
    }
  });

  it('(c) 30 digits at width 320: any alignment and wrapping grid stay within scene width and single-line', () => {
    const big = '9'.repeat(30), kits = [undefined, spyKit().kit];
    const progs = [`root = Stack([Card([${card(big)}])], "column", "m", "start")\n`, `root = Stack([Card([${card(big)}])], "column", "m", "center")\n`,
      grid([big, '1,234,567,890,123,456']), `root = Stack([Card([${card('1,234,567,890,123,456')}])], "column", "m", "start")\n`];
    for (const p of progs) for (const kit of kits) {
      const s = run(p, 320, kit);
      for (const n of s.nodes.filter((x) => x.primitive === 'Number' || x.primitive === 'Surface')) expect(n.rect.x + n.rect.w, p).toBeLessThanOrEqual(320 + 1e-6);
      for (const n of nums(s)) expect(n.rect.h).toBeLessThanOrEqual(kit ? NUM.lineHeight : 44.8 + 1e-6);
    }
  });

  it('stream: "12" -> "1200" -> "1200.5" keeps primitive and key while updating width and props', () => {
    const seen = ['12', '1200', '1200.5'].map((v) => nums(run(`root = Text("number", "${v}")\n`, 400, spyKit().kit))[0]!);
    expect(new Set(seen.map((n) => n.key)).size).toBe(1);
    expect(seen.map((n) => n.props.value)).toEqual([12, 1200, 1200.5]);
    expect(seen.map((n) => n.props.decimals)).toEqual([0, 0, 1]);
  });

  it('(e) fixture Metric measures Number with Number style', () => {
    const { kit, calls } = spyKit();
    run('root = Metric("Count", 12.5)\n', 400, kit, { library: LIB });
    expect(calls.filter(([, t]) => t === '12.5').map(([s]) => s)).toEqual(['Number']);
    const c2 = spyKit(); // decimals clamped to 4: measured string uses toFixed(decimals) matching kit rendering
    run('root = Metric("Count", 1.234567)\n', 400, c2.kit, { library: LIB });
    expect(c2.calls.filter(([s]) => s === 'Number')).toEqual([['Number', '1.2346']]);
  });

  it('every kit metrics.json defines the Number style', () => {
    for (const k of ['blueprint', 'atelier', 'hardware']) expect(metrics(k).styles.Number!.lineHeight).toBeGreaterThan(0);
  });
});

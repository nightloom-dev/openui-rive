import { describe, expect, it } from 'vitest';
import { renderElement } from '../../src/modules/core/components/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { fakeCtx } from './fake-ctx';

/** Узлы с primitive: ключ — цепочка owner/id от корня. */
function prims(n: VNode, path: string[] = [], out = new Map<string, VNode>()): Map<string, VNode> {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  if (n.primitive) out.set(p.join('/'), n);
  for (const c of n.children ?? []) prims(c, p, out);
  return out;
}
const texts = (n: VNode) => [n.props?.text, n.props?.label, n.props?.placeholder, n.text?.text].filter((v): v is string => typeof v === 'string');
const make = () => createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });

// строки с \n, \", \\, \t и \u-escape; \\ всегда перед буквой (не \n, не \t)
const PROGRAMS = [
  'root = Stack([h, t, m, b])\nh = CardHeader("T\\n\\"q\\"", "s\\\\x\\t\\u00e9y")\nt = TextContent("a\\n\\nb \\"c\\" d\\\\e\\tf \\u00e9g")\n' +
    'm = MarkDownRenderer("# H\\n\\npar\\\\a\\n\\n- i\\tj \\"k\\"")\nb = Button("L\\n\\"x\\" \\\\y \\u00e9")\n',
  'root = Tabs([a])\na = TabItem("t\\"x\\\\y", [c])\nc = TextContent("p\\n\\nq \\"r\\" \\\\s\\tz \\u00e9")\n',
  'root = Stack([f])\nf = Form("f", bs, [fc])\nbs = Buttons([b])\nb = Button("Go")\nfc = FormControl("L\\"x\\"", i, "H\\"h\\"\\nsecond")\n' +
    'i = Input("n", "P\\"q\\" \\u00e9\\tz")\n',
  '$x = "a\\n\\nb \\"c\\" \\u00e9"\nroot = Stack([t])\nt = TextContent($x)\n',
];

describe('посимвольный стрим через runtime.draw (AC-4)', () => {
  for (const src of PROGRAMS) it(src.slice(0, 40), () => {
    const rt = make();
    const { ctx } = fakeCtx({ streaming: true });
    let prev = new Map<string, VNode>();
    for (let i = 1; i <= src.length; i++) {
      const prefix = src.slice(0, i);
      const { root } = rt.draw(prefix, true);
      if (!root) continue;
      const cur = prims(renderElement(root, ctx));
      for (const [k, n] of prev) expect(cur.get(k)?.primitive, `${k} @${i}`).toBe(n.primitive);
      const odd = (/\\+$/.exec(prefix)?.[0].length ?? 0) % 2 === 1;
      for (const [k, n] of cur) for (const v of texts(n)) {
        expect(v, `${k} @${i}`).not.toMatch(/\\[nt"u]/); // сырой escape: строка не декодирована
        if (!odd) expect(v.endsWith('\\') && !/\\\\$/.test(prefix.slice(-2)), `${k} @${i}: ${JSON.stringify(v)}`).toBe(false);
      }
      prev = cur;
    }
    rt.dispose();
  });

  it('чётное число слэшей в конце префикса сохраняется, нечётное срезается', () => {
    const rt = make();
    const text = (p: string) => (rt.draw(`root = TextContent("${p}`, true).root?.props.text);
    expect(text('a\\\\')).toBe('a\\');
    expect(text('a\\n\\\\')).toBe('a\n\\');
    expect(text('a\\n\\\\u00')).toBe('a\n\\u00'); // чётные слэши перед u — не escape
    expect(text('a\\')).toBe('a');
    expect(text('a\\\\\\')).toBe('a\\');
    expect(text('a\\n\\u00e')).toBe('a\n');
    expect(text('a\\u')).toBe('a');
    rt.dispose();
  });

  it('streaming false: текст не трогается, висящий слэш остаётся как раньше (сырая строка)', () => {
    const t = (src: string, st: boolean) => make().draw(src, st).root?.props.text;
    expect(t('root = TextContent("a\\', false)).toBe('a\\');
    expect(t('root = TextContent("a\\n\\u00e', false)).toBe('a\\n\\u00e');
    expect(t('root = TextContent("a\\', true)).toBe('a');
  });
});

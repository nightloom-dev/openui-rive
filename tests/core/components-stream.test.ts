import { describe, expect, it, vi } from 'vitest';
import { renderElement } from '../../src/modules/core/components/index';
import { createRuntime, type LibrarySpec } from '../../src/modules/core/runtime/index';
import type { VNode } from '../../src/modules/core/types';
import spec from '../../spec/openui-library.json';
import { fakeCtx } from './fake-ctx';

/** Nodes with a primitive: key is the owner/id chain from the root. */
function prims(n: VNode, path: string[] = [], out = new Map<string, VNode>()): Map<string, VNode> {
  const p = [...path, n.owner ?? '', n.id].filter(Boolean);
  if (n.primitive) out.set(p.join('/'), n);
  for (const c of n.children ?? []) prims(c, p, out);
  return out;
}
const texts = (n: VNode) => [n.props?.text, n.props?.label, n.props?.placeholder, n.text?.text].filter((v): v is string => typeof v === 'string');
// Input texts passed by runtime into lang-core parser render (pass-through spy).
const rendered = vi.hoisted(() => [] as string[]);
vi.mock('@openuidev/lang-core/runtime', async (orig) => {
  const mod = await orig<typeof import('@openuidev/lang-core/runtime')>();
  return { ...mod, createRendererRuntime: (o: Parameters<typeof mod.createRendererRuntime>[0]) => {
    const rt = mod.createRendererRuntime(o), render = rt.render.bind(rt);
    return Object.assign(rt, { render: (t: string, st: boolean) => { rendered.push(t); return render(t, st); } });
  } };
});
const make = () => createRuntime({ spec: spec as unknown as LibrarySpec, onAction() {} });

// strings with \n, \", \\, \t, and \u escapes; \\ always precedes a letter (not \n or \t)
const PROGRAMS = [
  'root = Stack([h, t, m, b])\nh = CardHeader("T\\n\\"q\\"", "s\\\\x\\t\\u00e9y")\nt = TextContent("a\\n\\nb \\"c\\" d\\\\e\\tf \\u00e9g")\n' +
    'm = MarkDownRenderer("# H\\n\\npar\\\\a\\n\\n- i\\tj \\"k\\"")\nb = Button("L\\n\\"x\\" \\\\y \\u00e9")\n',
  'root = Tabs([a])\na = TabItem("t\\"x\\\\y", [c])\nc = TextContent("p\\n\\nq \\"r\\" \\\\s\\tz \\u00e9")\n',
  'root = Stack([f])\nf = Form("f", bs, [fc])\nbs = Buttons([b])\nb = Button("Go")\nfc = FormControl("L\\"x\\"", i, "H\\"h\\"\\nsecond")\n' +
    'i = Input("n", "P\\"q\\" \\u00e9\\tz")\n',
  '$x = "a\\n\\nb \\"c\\" \\u00e9"\nroot = Stack([t])\nt = TextContent($x)\n',
];

describe('char-by-char stream via runtime.draw', () => {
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
        expect(v, `${k} @${i}`).not.toMatch(/\\[nt"u]/); // raw escape: string was not decoded
        if (!odd) expect(v.endsWith('\\') && !/\\\\$/.test(prefix.slice(-2)), `${k} @${i}: ${JSON.stringify(v)}`).toBe(false);
      }
      prev = cur;
    }
    rt.dispose();
  });

  it('even trailing backslashes are kept, odd trailing backslashes are trimmed', () => {
    const rt = make();
    const text = (p: string) => (rt.draw(`root = TextContent("${p}`, true).root?.props.text);
    expect(text('a\\\\')).toBe('a\\');
    expect(text('a\\n\\\\')).toBe('a\n\\');
    expect(text('a\\n\\\\u00')).toBe('a\n\\u00'); // even backslashes before u are not an escape
    expect(text('a\\')).toBe('a');
    expect(text('a\\\\\\')).toBe('a\\');
    expect(text('a\\n\\u00e')).toBe('a\n');
    expect(text('a\\u')).toBe('a');
    rt.dispose();
  });

  it('streaming false: text reaches parser unmodified', () => {
    for (const src of ['root = TextContent("a\\', 'root = TextContent("a\\n\\u00e', 'root = TextContent("x") /', 't = 1\nt = 2']) {
      rendered.length = 0;
      make().draw(src, false);
      expect(rendered.length).toBeGreaterThan(0);
      expect(new Set(rendered)).toEqual(new Set([src]));
    }
    rendered.length = 0;
    make().draw('root = TextContent("a\\', true);
    expect(rendered[0]).toBe('root = TextContent("a');
  });
});

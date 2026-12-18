// Architecture tests for the core module: automated checks for registry coverage and portability.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import spec from '../../spec/openui-library.json';
import { cards } from '../../src/modules/core/components/cards';
import { charts } from '../../src/modules/core/components/charts';
import { content } from '../../src/modules/core/components/content';
import { forms2 } from '../../src/modules/core/components/forms2';
import { registry } from '../../src/modules/core/components/index';
import { layout3 } from '../../src/modules/core/components/layout3';

const T1 = ['Stack', 'Card', 'CardHeader', 'TextContent', 'MarkDownRenderer', 'Button', 'Buttons', 'Tabs', 'TabItem',
  'Table', 'Col', 'BarChart', 'Series', 'Form', 'FormControl', 'Input', 'Select', 'SelectItem'];

it('registry groups are disjoint, do not overlap base tier, and every name exists in the library spec', () => {
  const all = [...T1, ...[forms2, charts, content, layout3, cards].flatMap((g) => Object.keys(g))];
  expect(all.filter((n, i) => all.indexOf(n) !== i)).toEqual([]);
  expect(Object.keys(registry).sort()).toEqual([...all].sort());
  expect(all.filter((n) => !Object.hasOwn(spec.components, n))).toEqual([]);
});

const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? sources(join(dir, e.name)) : /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [join(dir, e.name)] : []);

it('Core and contracts are portable — no DOM, node:, zod, or Rive dependencies', () => {
  const bad = new RegExp([
    String.raw`\bfrom\s+['"](node:[^'"]*|zod(/[^'"]*)?|@rive-app/[^'"]*)['"]`,
    String.raw`\b(document|window|navigator|HTMLElement|HTMLCanvasElement|requestAnimationFrame)\b`,
    String.raw`\bprocess\.(env|argv|cwd)\b`,
  ].join('|'));
  const code = (line: string) => line.replace(/^\s*(\/\*|\*).*$/, '').replace(/\/\/.*$/, '');
  const hits = ['src/modules/core', 'src/contracts'].flatMap(sources).flatMap((f) =>
    readFileSync(f, 'utf8').split('\n').flatMap((line, i) => (bad.test(code(line)) ? [`${f}:${i + 1}`] : [])));
  expect(hits).toEqual([]);
});

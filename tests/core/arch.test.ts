// Арх-тесты модуля core: машинные проверки INV-10 и INV-11 (docs/architecture/INVARIANTS.md).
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

it('INV-11: группы реестра не пересекаются, не перекрывают T1, каждое имя есть в спеке', () => {
  const all = [...T1, ...[forms2, charts, content, layout3, cards].flatMap((g) => Object.keys(g))];
  expect(all.filter((n, i) => all.indexOf(n) !== i)).toEqual([]);
  expect(Object.keys(registry).sort()).toEqual([...all].sort());
  expect(all.filter((n) => !Object.hasOwn(spec.components, n))).toEqual([]);
});

const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? sources(join(dir, e.name)) : /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [join(dir, e.name)] : []);

it('INV-10: Core и контракты переносимы — без DOM, node:, zod и Rive', () => {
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

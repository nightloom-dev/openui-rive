import { expect, it } from 'vitest';
import { sceneProblems } from '../../src/contracts/index';
import { layoutScene, stubKit } from '../../src/modules/core/layout/index';
import type { VNode } from '../../src/modules/core/types';

// 60 карточек (корень-контейнер не в сцене) × (карточка + 4 ребёнка) = 300 primitive-узлов
const card = (i: number): VNode => ({
  id: `c${i}`, primitive: 'Surface', style: { pad: 1, gap: 1 },
  children: [
    { id: 'h', primitive: 'Text', text: { style: 'h3', text: `Card ${i}` } },
    { id: 'p', primitive: 'Text', text: { style: 'body', text: `Lorem ipsum dolor sit amet ${i} `.repeat(4) } },
    { id: 'b', primitive: 'Button', text: { style: 'Button', text: 'Open' }, on: { click() {} } },
    { id: 'd', primitive: 'Divider', style: { h: '1px' } },
  ],
});
const tree: VNode = { id: '', children: Array.from({ length: 60 }, (_, i) => card(i)) };

it('раскладка 300 узлов (AC-7)', () => {
  const kit = stubKit();
  expect(layoutScene(tree, 800, kit).scene.nodes).toHaveLength(300);
  const ms: number[] = [];
  for (let i = 0; i < 50; i++) {
    const t = performance.now();
    const { scene } = layoutScene(tree, 800, kit);
    ms.push(performance.now() - t);
    if (i === 0) expect(sceneProblems(scene)).toEqual([]);
  }
  ms.sort((a, b) => a - b);
  const median = ms[25]!;
  console.log(`layout 300 nodes: median ${median.toFixed(2)} ms`);
  if (process.env.BENCH) expect(median).toBeLessThan(4);
});

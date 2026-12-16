// JSON-сцены контракта v0 (PHASE0 §4): хост и песочница работают на них до готовности Core.
// Написаны руками; после N6 их перегенерирует Core. Годность каждой проверяет scenes.test.ts (`sceneProblems`).
import type { Scene } from '../index';
import chart from './scenes/chart.json';
import form from './scenes/form.json';
import nodes300 from './scenes/nodes-300.json';
import stream1 from './scenes/stream-ghosts-1.json';
import stream2 from './scenes/stream-ghosts-2.json';
import stream3 from './scenes/stream-ghosts-3.json';
import stream4 from './scenes/stream-ghosts-4.json';

// TS выводит из JSON `primitive: string`, поэтому приведение; соответствие `Scene` держит тест.
const scene = (json: unknown) => json as Scene;

/** Форма с Input и Slider, графики (Bar, Segment, Arc), 300 узлов. */
export const scenes: Record<'form' | 'chart' | 'nodes300', Scene> = {
  form: scene(form),
  chart: scene(chart),
  nodes300: scene(nodes300),
};

/** Кадры одного стрима: призраки `<id>/~ghost` сменяются узлами `<id>`, `<id>/…`; ключи остальных стабильны. */
export const streamFrames: Scene[] = [stream1, stream2, stream3, stream4].map(scene);

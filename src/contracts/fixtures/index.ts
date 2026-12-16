// Static JSON scene fixtures for testing the host, debug renderer, and playground without a live Core.
// Validated by scenes.test.ts (`sceneProblems`).
import type { Scene } from '../index';
import chart from './scenes/chart.json';
import form from './scenes/form.json';
import nodes300 from './scenes/nodes-300.json';
import stream1 from './scenes/stream-ghosts-1.json';
import stream2 from './scenes/stream-ghosts-2.json';
import stream3 from './scenes/stream-ghosts-3.json';
import stream4 from './scenes/stream-ghosts-4.json';

// TS widens JSON `primitive` to `string`, so cast here; scenes.test.ts verifies `Scene` conformance.
const scene = (json: unknown) => json as Scene;

/** Form with Input and Slider, charts (Bar, Segment, Arc), and a 300-node stress scene. */
export const scenes: Record<'form' | 'chart' | 'nodes300', Scene> = {
  form: scene(form),
  chart: scene(chart),
  nodes300: scene(nodes300),
};

/** Frames of a single stream: `<id>/~ghost` placeholders are replaced by `<id>`, `<id>/…` while other keys stay stable. */
export const streamFrames: Scene[] = [stream1, stream2, stream3, stream4].map(scene);

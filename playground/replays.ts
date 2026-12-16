// Replays for the sandbox: source chunks with timings plus the fake-Core frames they map to.
// Real recorded LLM streams (playground/streams/*.jsonl) replace these once Core exists.
import { scenes, streamFrames } from '../src/contracts/fixtures';
import type { CoreError, Scene } from '../src/contracts';

export interface Replay {
  name: string;
  /** `text` is pushed to Core `at` ms after the start (at speed x1). */
  chunks: { at: number; text: string }[];
  frames: Scene[];
  errors?: CoreError[];
}

const single = (name: string, text: string, scene: Scene, errors?: CoreError[]): Replay => ({
  name,
  chunks: [{ at: 0, text }],
  frames: [scene],
  errors,
});

export const replays: Replay[] = [
  {
    name: 'stream-ghosts',
    chunks: [
      'root = Surface([header, kpis, chart])\n',
      'header = Text("Q4 revenue", "h1")\n',
      'kpis = Row([Number(1240), Number(86)])\n',
      'chart = BarChart(data)\n',
    ].map((text, i) => ({ at: i * 400, text })),
    frames: streamFrames,
  },
  single('form', 'root = Surface([name, volume])\nname = Input("Name")\nvolume = Slider(0, 100)\n', scenes.form),
  single('chart', 'root = Surface([chart])\nchart = BarChart(data)\n', scenes.chart),
  single('nodes-300', 'root = Surface(items)\n', scenes.nodes300),
  {
    name: 'with-errors',
    chunks: ['root = Surface([x])\n', 'x = Unknown()\n', 'y = Text("done")\n'].map((text, i) => ({ at: i * 1000, text })),
    frames: [scenes.form, scenes.form, scenes.form],
    errors: [{ code: 'unknown-component', statementId: 'x', message: 'Unknown component "Unknown"' }],
  },
];

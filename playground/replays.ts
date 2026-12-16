// Replays for the sandbox: OpenUI Lang source chunks with timings, pushed into the real Core.
// Recorded LLM streams (playground/streams/*.jsonl) first, q4-revenue at the top; then hand-made fixtures.
export interface Replay {
  name: string;
  /** `text` is pushed to Core `at` ms after the start (at speed x1). */
  chunks: { at: number; text: string }[];
}

const timed = (name: string, parts: string[], step: number): Replay => ({
  name,
  chunks: parts.map((text, i) => ({ at: i * step, text })),
});
const single = (name: string, text: string): Replay => timed(name, [text], 0);

const items = Array.from({ length: 100 }, (_, i) => `TextContent("Item ${i + 1}")`).join(', ');

// `{t, chunk}` lines, `t` in ms since the request (docs/architecture/contracts/llm.md): the wait for the first token is cut.
// ponytail: q4-revenue-weekly edits q4-revenue (SPEC §5.6) and needs applyPatch playback; left out until the sandbox has it.
const PATCHES = new Set(['q4-revenue-weekly']);
const streams = import.meta.glob<string>('./streams/*.jsonl', { query: '?raw', import: 'default', eager: true });
const recorded: Replay[] = Object.entries(streams)
  .map(([path, jsonl]) => {
    const lines = jsonl.trim().split('\n').map((l) => JSON.parse(l) as { t: number; chunk: string });
    return { name: path.slice('./streams/'.length, -'.jsonl'.length), chunks: lines.map((l) => ({ at: l.t - lines[0]!.t, text: l.chunk })) };
  })
  .filter((r) => !PATCHES.has(r.name))
  .sort((a, b) => Number(b.name === 'q4-revenue') - Number(a.name === 'q4-revenue') || a.name.localeCompare(b.name));

export const replays: Replay[] = [
  ...recorded,
  // forward references: header/kpis/chart are used before they are defined (ghosts when enabled)
  timed('stream-ghosts', [
    'root = Stack([header, kpis, chart])\n',
    'header = CardHeader("Q4 revenue", "by region")\n',
    'kpis = Table([Col("Region", ["EU", "US"]), Col("Revenue", [1240, 860], "number")])\n',
    'chart = BarChart(["EU", "US"], [Series("Revenue", [1240, 860])])\n',
  ], 400),
  single('form', 'root = Stack([Form("signup", Buttons([Button("Send", @ToAssistant("send"))]), [FormControl("Name", Input("name", "Your name", "text")), FormControl("Plan", Select("plan", [SelectItem("free", "Free"), SelectItem("pro", "Pro")], "Pick one"))])])\n'),
  single('chart', 'root = Stack([Card([CardHeader("Sales"), BarChart(["Q1", "Q2", "Q3"], [Series("2026", [10, 20, 15])])])])\n'),
  single('nodes-300', `root = Stack([${items}])\n`),
  timed('with-errors', [
    'root = Stack([x, y])\n',
    'x = Unknown()\n',
    'y = TextContent("done")\n',
  ], 1000),
];

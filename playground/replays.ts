// Replays for the sandbox: OpenUI Lang source chunks with timings, pushed into the real Core.
// Real recorded LLM streams (playground/streams/*.jsonl) replace these later.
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

export const replays: Replay[] = [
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

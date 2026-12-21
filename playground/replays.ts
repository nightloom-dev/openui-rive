// Replays for the sandbox: OpenUI Lang source chunks with timings, pushed into the real Core.
// Recorded LLM streams (playground/streams/*.jsonl) first, q4-revenue at the top; then hand-made fixtures.
import { SCENARIOS } from '../src/modules/llm/scenario-list';
import { SHOWCASE } from './showcase';

export interface Replay {
  name: string;
  /** `text` is pushed to Core `at` ms after the start (at speed x1). */
  chunks: { at: number; text: string }[];
  /** Patch replay (SPEC §5.6): the program to `reset` Core to; the chunks are then `applyPatch`ed. */
  base?: string;
}

const timed = (name: string, parts: string[], step: number): Replay => ({
  name,
  chunks: parts.map((text, i) => ({ at: i * step, text })),
});
const single = (name: string, text: string): Replay => timed(name, [text], 0);

const items = Array.from({ length: 300 }, (_, i) => `TextContent("Item ${i + 1}")`).join(', ');

// `{t, chunk}` lines, `t` in ms since the request (docs/architecture/contracts/llm.md): the wait for the first token is cut.
const streams = import.meta.glob<string>('./streams/*.jsonl', { query: '?raw', import: 'default', eager: true });
const lines = (jsonl: string) => jsonl.trim().split('\n').map((l) => JSON.parse(l) as { t: number; chunk: string });
const stream = (name: string) => lines(streams[`./streams/${name}.jsonl`]!);
const basedOn = new Map(SCENARIOS.map((s) => [s.name, s.basedOn]));
const recorded: Replay[] = Object.keys(streams)
  .map((path) => path.slice('./streams/'.length, -'.jsonl'.length))
  .map((name) => {
    const ls = stream(name);
    const base = basedOn.get(name);
    return { name, chunks: ls.map((l) => ({ at: l.t - ls[0]!.t, text: l.chunk })), ...(base && { base: stream(base).map((l) => l.chunk).join('') }) };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

// UPGRADE_PLAN 4.6.1: the strongest recorded scenarios on top, the rest as they come; fixtures (nodes-300) stay after the 8 recorded + probe (e2e ac-20).
const TOP = ['q4-revenue', 'q4-revenue-weekly', 'settings', 'signup'];
// .riv-component replays (b49.34) and the show-as-line patch are outside the 8 scenarios: after the fixtures, so the first 9 options stay the 8 + probe.
const COMPONENTS = ['gauge-forecast', 'rating-feedback', 'status-mascot', 'show-as-line'];
const rank = (r: Replay) => { const i = TOP.indexOf(r.name); return COMPONENTS.includes(r.name) ? TOP.length + 1 : i < 0 ? TOP.length : i; };

// AC-29: the crown patch replay. A BarChart, then a 3-line patch: the same statement `sales` becomes a LineChart (same key, chart.kind bar -> line).
const SHOW_AS_LINE_BASE = `root = Stack([head, sales])
head = CardHeader("Sales", "by quarter")
sales = BarChart(["Q1", "Q2", "Q3", "Q4"], [Series("2026", [10, 20, 15, 28])], "grouped", "Quarter", "Revenue ($M)")
`;
const SHOW_AS_LINE_PATCH = [
  'head = CardHeader("Sales", "shown as a line")\n',
  'sales = LineChart(["Q1", "Q2", "Q3", "Q4"], [Series("2026", [10, 20, 15, 28])], "natural", "Quarter", "Revenue ($M)")\n',
  'root = Stack([head, sales])\n',
];

const all: Replay[] = [
  ...recorded,
  { ...timed('show-as-line', SHOW_AS_LINE_PATCH, 300), base: SHOW_AS_LINE_BASE },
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
  timed('showcase', SHOWCASE, 150),
];

export const replays: Replay[] = all.sort((a, b) => rank(a) - rank(b)); // stable: ties keep the order above

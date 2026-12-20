// Showcase replay: the six reference objects of a kit's design showcase as an OpenUI Lang replay (plain data, no Vite).
// The sandbox plays it as `showcase` (replays.ts), and `npm run kit-compare` frames each card by its statement key.

/** Reference section (`kits/kitgen/design/<kit>/showcase/index.html`) and the card statement that draws the object. */
export const OBJECTS = [
  { name: 'Surface', section: 'c-surface', key: 'surfaceCard' },
  { name: 'Text', section: 'c-text', key: 'textCard' },
  { name: 'Number', section: 'c-number', key: 'numberCard' },
  { name: 'Button', section: 'c-button', key: 'buttonCard' },
  { name: 'Slider', section: 'c-slider', key: 'sliderCard' },
  { name: 'LineChart', section: 'c-chart', key: 'chartCard' },
];

/** Label of the card's disabled Button (kit-compare sets `disabled` on it). */
export const DISABLED = 'Disabled';

// Reference showcase data: 1,284 customers at $38 growing 4.5% a month over 12 months, arranged in a two-row bento grid.
const months = `["Now", ${Array.from({ length: 12 }, (_, i) => `"${i + 1} mo"`).join(', ')}]`;
// A card's head: the object's icon and name on the left (.cell-head[data-icon]), the rest on the right. The reference
// draws its own two-tone icons; the nearest Lucide glyph of the kit stands in.
const ICONS: Record<string, string> = { Number: 'hash', LineChart: 'chart-line', Slider: 'sliders', Button: 'square-pen',
  Text: 'file-text', Surface: 'square' };
const head = (name: string, ...rest: string[]) => {
  const title = `TextContent("${name}", "small-heavy")`;
  return `Stack([${ICONS[name] ? `Stack([Icon("${ICONS[name]}"), ${title}], "row", "s", "center")` : title}${rest.map((r) => `, ${r}`).join('')}], "row", "m", "center", "between")`;
};
export const SHOWCASE = [
  'root = Stack([top, bottom], "column", "m")\n',
  'top = Stack([left, chartCard], "row", "m", "stretch", "start", true)\n',
  'left = Stack([numberCard, sliderCard], "column", "m")\n',
  `numberCard = Card([${head('Number', 'TextContent("Live · every 3 s", "small")')}, TextContent("MRR in 12 months", "small"), Text("number", "$82745", "+69.6%", "metric", "lg"), stats])\n`,
  'stats = Stack([Card([TextContent("Today", "small"), Text("number", "$48792", null, null, "md")], "sunk"), Card([TextContent("Customers at term", "small"), Text("number", "2178", null, null, "md")], "sunk")], "row", "m", "stretch")\n',
  `chartCard = Card([${head('LineChart')}, Tabs([TabItem("revenue", "Revenue", [revenue]), TabItem("clients", "Customers", [clients]), TabItem("profit", "Profit", [profit])]), TextContent("Every three seconds a trace sweeps along the curve to deliver a new value while beacon rings radiate from the final point. Crosshairs read out both axes with a dimension drop line, and a pin marks the selected month.", "small")])\n`,
  `revenue = LineChart(${months}, [Series("Revenue", [48792, 50988, 53282, 55680, 58185, 60804, 63540, 66399, 69387, 72510, 75772, 79182, 82745])], "linear")\n`,
  `clients = LineChart(${months}, [Series("Customers", [1284, 1342, 1402, 1465, 1531, 1600, 1672, 1747, 1826, 1908, 1994, 2084, 2178])], "linear")\n`,
  `profit = LineChart(${months}, [Series("Profit", [12251, 13612, 15035, 16521, 18075, 19698, 21395, 23167, 25020, 26956, 28979, 31093, 33302])], "linear")\n`,
  `sliderCard = Card([${head('Slider')}, TextContent("Monthly growth · scale, thumb and callout", "small"), Slider("growth", "continuous", 0, 12, 0.1, [4.5], "Monthly growth, percent"), ${head('Horizon · 1-month steps', 'Text("number", "12 mo", null, null, "md")')}, Slider("months", "discrete", 1, 12, 1, [12], "Forecast horizon, months")])\n`,
  'bottom = Stack([buttonCard, textCard, surfaceCard], "row", "m", "stretch", "start", true)\n',
  // Note: Core's Button has no size (buttons.ts), so Small differs from Secondary by its label only. OpenUI's Button has
  // no disabled prop: kit-compare marks the Button labelled DISABLED disabled on the scene.
  `buttonCard = Card([${head('Button')}, Buttons([Button("Primary", null, "primary"), Button("Secondary", null, "secondary"), Button("Ghost", null, "tertiary"), Button("Small", null, "secondary", null, "small"), Button("${DISABLED}", null, "primary", null, "small")]), TextContent("Hover to inspect extended corner ticks. Pressing fills the button with 45° hatching; releasing drains the hatch and traces the outline.", "small")])\n`,
  `textCard = Card([${head('Text')}, TextContent("Summary", "large-heavy"), TextContent("At 4.5% monthly growth, revenue reaches $82,745 in 12 months—up 70% from today's $48,792."), ${head('Text streams token by token', 'Button("Rewrite", null, "tertiary", null, "small")')}])\n`,
  `surfaceCard = Card([${head('Surface')}, TextContent("Sheet on the grid: the outline snaps to grid lines with registration crosses at the corners. Hover to rotate the crosses, reveal dimensions, and march dashes around the perimeter. Incoming impulses send a dashed pulse along the border.", "small"), Card([TextContent("Inset: hidden line", "small"), Button("Pulse", null, "secondary", null, "small")], "sunk", "row", "m", "center", "between")])\n`,
];

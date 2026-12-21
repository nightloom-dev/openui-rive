// ADR-0021 (kit-compare): the six objects of a kit's reference page as an OpenUI Lang replay, plain data (no Vite):
// the sandbox plays it as `showcase` (replays.ts), `npm run kit-compare` frames each card by its statement key.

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

// The page's data and texts: 1 284 clients at $38 growing 4.5 % a month, 12 months; its bento as two rows.
const months = `["Сейчас", ${Array.from({ length: 12 }, (_, i) => `"${i + 1} мес"`).join(', ')}]`;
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
  `numberCard = Card([${head('Number', 'TextContent("Live · раз в 3 с", "small")')}, TextContent("MRR через 12 месяцев", "small"), Text("number", "$82745", "+69,6%", "metric", "lg"), stats])\n`,
  'stats = Stack([Card([TextContent("Сегодня", "small"), Text("number", "$48792", null, null, "md")], "sunk"), Card([TextContent("Клиентов к сроку", "small"), Text("number", "2178", null, null, "md")], "sunk")], "row", "m", "stretch")\n',
  `chartCard = Card([${head('LineChart')}, Tabs([TabItem("revenue", "Выручка", [revenue]), TabItem("clients", "Клиенты", [clients]), TabItem("profit", "Прибыль", [profit])]), TextContent("Раз в три секунды перо проходит по линии и приносит новое значение, от последней точки расходятся круги-локаторы. Перекрестие даёт отсчёты на осях, от точки до оси встаёт размерная линия. Метка стоит на выбранном месяце.", "small")])\n`,
  `revenue = LineChart(${months}, [Series("Выручка", [48792, 50988, 53282, 55680, 58185, 60804, 63540, 66399, 69387, 72510, 75772, 79182, 82745])], "linear")\n`,
  `clients = LineChart(${months}, [Series("Клиенты", [1284, 1342, 1402, 1465, 1531, 1600, 1672, 1747, 1826, 1908, 1994, 2084, 2178])], "linear")\n`,
  `profit = LineChart(${months}, [Series("Прибыль", [12251, 13612, 15035, 16521, 18075, 19698, 21395, 23167, 25020, 26956, 28979, 31093, 33302])], "linear")\n`,
  `sliderCard = Card([${head('Slider')}, TextContent("Рост в месяц · линейка, губка и выноска", "small"), Slider("growth", "continuous", 0, 12, 0.1, [4.5], "Рост в месяц, процентов"), ${head('Горизонт · шаг в месяц', 'Text("number", "12 мес", null, null, "md")')}, Slider("months", "discrete", 1, 12, 1, [12], "Горизонт прогноза, месяцев")])\n`,
  'bottom = Stack([buttonCard, textCard, surfaceCard], "row", "m", "stretch", "start", true)\n',
  // ponytail: Core's Button has no size (buttons.ts): Small differs from Secondary by its label only. OpenUI's Button has
  // no disabled: kit-compare marks the Button labelled DISABLED disabled on the scene.
  `buttonCard = Card([${head('Button')}, Buttons([Button("Primary", null, "primary"), Button("Secondary", null, "secondary"), Button("Ghost", null, "tertiary"), Button("Small", null, "secondary", null, "small"), Button("${DISABLED}", null, "primary", null, "small")]), TextContent("Подведите курсор: выносные линии уходят за углы ещё до наведения. Нажатие заливает клавишу штриховкой под 45°, при отпускании штриховка стекает, а перо обходит контур.", "small")])\n`,
  `textCard = Card([${head('Text')}, TextContent("Сводка", "large-heavy"), TextContent("При росте 4,5% в месяц выручка через 12 месяцев дойдёт до $82 745. Это +70% к сегодняшним $48 792."), ${head('Текст приходит по токену', 'Button("Переписать", null, "tertiary", null, "small")')}])\n`,
  `surfaceCard = Card([${head('Surface')}, TextContent("Лист на сетке: контур защёлкнут в её линии, по углам приводочные кресты. Наведите курсор: кресты повернутся, встанут размеры, по периметру поползёт пунктир. Чужой импульс лист встречает пробегом пунктира по контуру.", "small"), Card([TextContent("Inset: скрытая линия", "small"), Button("Импульс", null, "secondary", null, "small")], "sunk", "row", "m", "center", "between")])\n`,
];

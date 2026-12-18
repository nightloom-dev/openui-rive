// openui_rive-0et.19: на узкой ширине ни один узел сцены не выходит за её край; ярлыки Tabs переносятся на новую строку.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { cut, streamCheck } from './ac4';

const read = (f: string) => fs.readFileSync(path.resolve(import.meta.dirname, f), 'utf8');
const WIDTHS = [240, 320, 375];

/** Узлы с primitive за краем сцены или с нулевым/отрицательным размером. */
function outside(s: Scene, w: number): string[] {
  return [...sceneProblems(s), ...s.nodes.flatMap((n) => {
    const { x, w: nw, h } = n.rect;
    return n.primitive && (x < -0.5 || x + nw > w + 0.5 || nw <= 0 || h <= 0) ? [`${n.key} ${n.primitive} x=${x} w=${nw} @${w}`] : [];
  })];
}

// ponytail: ряд Stack без wrap переполняется на узкой ширине — модель должна ставить wrap; сжатие невозможно без min-content в Yoga
const programs: Record<string, string> = {
  btns: `root = Buttons([Button("Alpha long label", @ToAssistant("a")), Button("Beta long label", @ToAssistant("b")), Button("Gamma long label", @ToAssistant("c"))], "row")`,
  tags: `root = TagBlock(["alpha-long", "beta-long-tag", "gamma-longer-tag", "delta", "epsilon-extra-long-tag"], "lg")`,
  chips: `root = Chips("c", "multiple", [ChipItem("a", "Alpha long chip"), ChipItem("b", "Beta long chip"), ChipItem("c", "Gamma long chip")])`,
  steps: `root = Steps([StepsItem("A long step title here", "Some long details of the step that wrap"), StepsItem("Second", "d")])`,
  list: `root = ListBlock([ListItem("A very long item title that goes on", "and a long subtitle too", {src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", alt: "i"}, "Open action", @ToAssistant("x")), ListItem("Short", "s")], "image")`,
  ent: `root = EntityList([{left: "A long left label here", right: "A long right value 1234567"}, {left: "b", right: "1"}], "default", {left: "Header left long", right: "Header right"}, {left: "Footer left long", right: "Footer right"})`,
  table: `root = Table([Col("Long column one", ["aaaaaaaaaaaaaaa", "b"]), Col("Long column two", [123456789, 2], "number"), Col("Long column three", ["cccccccccccccc", "d"]), Col("Act", ["go", "go"], "action")])`,
  form: `root = Form("f", Buttons([Button("Submit long label", @ToAssistant("s")), Button("Cancel long label", @ToAssistant("c"))]), [FormControl("A long label for this field", Input("i", "placeholder"), "hint text that is long"), FormControl("Pick", Select("s", [SelectItem("a", "A long option label")], "choose")), FormControl("Radio", RadioGroup("r", [RadioItem("A long radio label", "A long radio description text", "a")])), FormControl("Slider", Slider("sl", "continuous", 0, 100, 1, [20], "Amount")), FormControl("Date", DatePicker("d", "range")), FormControl("Chk", CheckBoxGroup("cb", [CheckBoxItem("A long check label", "A long check description text", "x")])), FormControl("Opt", OptionCards("o", "single", [OptionCard("a", "Long option title here", "long subtitle for it")])), FormControl("Sw", SwitchGroup("sw", [SwitchItem("Long switch label", "Long switch description text", "w")], "card")), FormControl("Area", TextArea("t", "placeholder text", 3))])`,
  charts: `root = Stack([BarChart(["Jan long", "Feb long", "Mar long", "Apr long", "May long", "Jun long"], [Series("Revenue", [10, 20, 30, 15, 25, 5]), Series("Cost", [5, 10, 15, 8, 12, 3])], "grouped", "x axis label long", "y axis label long"), LineChart(["a", "b", "c"], [Series("s", [1, 2, 3])]), PieChart(["Alpha long", "Beta long"], [3, 4], "donut"), RadarChart(["a long axis", "b long axis", "c long axis"], [Series("s", [1, 2, 3])]), HorizontalBarChart(["A long category name", "b"], [Series("s", [4, 5])]), SingleStackedBarChart(["Alpha long", "Beta long"], [3, 4]), ScatterChart([ScatterSeries("n", [Point(1, 2), Point(3, 4)])], "xl", "yl"), AreaChart(["a", "b"], [Series("s", [1, 2])]), RadialChart(["a long", "b long"], [1, 2])])`,
  content: `root = Stack([CodeBlock("ts", "const aVeryLongIdentifierName = anotherVeryLongFunctionName(argumentNumberOne, argumentNumberTwo);"), Callout("info", "A long callout title here", "A long callout description that goes on and on"), TextCallout("info", "Long title", "Long description text here that wraps"), MarkDownRenderer("# Head\\n\\nA paragraph with a verylongwordwithoutspacesthatcannotwrapatallhere and more text\\n\\n- item one long\\n- item two"), ImageGallery([{src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'/%3E", alt: "a", details: "details long text"}, {src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'/%3E", alt: "b"}]), ImageBlock("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'/%3E", "alt"), InlineHeader("A long header text here", "and a long description text"), IconButton("n", Icon("star"), @ToAssistant("x"), "primary", "large", "circle"), Accordion([AccordionItem("a", "A long accordion trigger here", [TextContent("body")])]), Separator()])`,
  cards: `root = Stack([MetricIndicatorInline("$1,234,567", "versus last quarter long", {direction: "up", value: 12}), BoldText("number", "1234567890", "a long subtext here", "text", "lg"), IconText(Icon("star"), "info", "m", "A long icon text title", "A long subtitle text", true, "horizontal"), OverviewCardBlock([OverviewCardItem("o1", IconText(Icon("star"), "info", "m", "Long title here", "sub"), MetricIndicatorInline("$1,234,567", "vs", {direction: "up", value: 5})), OverviewCardItem("o2", IconText(Icon("star"), "info", "m", "Long title two", "sub"), MetricIndicatorInline("$1", "vs", {direction: "up", value: 5}))], "grid", false), SnippetCardBlock([SnippetCardItem("s1", IconText(Icon("star"), "info", "m", "Starred long", "12 items long", true, "horizontal"), BoldText("number", "1200000", "total long"))], "grid", false), Carousel([[TextContent("Slide one: welcome long text here")], [TagBlock(["fast", "small"], "sm")]], "card")])`,
};

describe('узкая ширина: ничто не выходит за сцену', () => {
  for (const w of WIDTHS) {
    for (const f of ['gallery', 't1']) {
      it(`${f}.oui @${w}: каждая вкладка${f === 'gallery' ? ' и открытая Modal' : ''}`, () => {
        const c = createCore();
        c.reset(read(`../../spec/${f}.oui`));
        expect(outside(c.layout(w), w)).toEqual([]);
        const tabs = c.layout(w).nodes.filter((n) => n.role === 'tab');
        expect(tabs.length).toBeGreaterThan(1);
        for (const t of tabs) {
          c.dispatch({ type: 'click', key: t.key });
          expect(outside(c.layout(w), w), t.key).toEqual([]);
        }
        if (f === 'gallery') {
          c.dispatch({ type: 'click', key: c.layout(w).nodes.find((n) => n.label === 'Open dialog')!.key });
          expect(c.layout(w).nodes.some((n) => n.key.startsWith('demoModal'))).toBe(true);
          expect(outside(c.layout(w), w)).toEqual([]);
        }
      });
    }
    for (const [name, p] of Object.entries(programs)) {
      it(`${name} @${w}`, () => {
        const c = createCore();
        c.reset(p);
        expect(c.errors()).toEqual([]);
        const s = c.layout(w);
        expect(s.nodes.length).toBeGreaterThan(0);
        expect(outside(s, w)).toEqual([]);
      });
    }
  }
});

const LABELS = ['Overview page', 'Revenue split', 'Customers', 'Operating cost', 'Forecasts', 'Risk register', 'Team roster', 'Appendix'];
const tabsProgram = (labels = LABELS) => `root = Tabs([${labels.map((l, i) => `TabItem("v${i}", "${l}", [TextContent("body ${i}")])`).join(', ')}])`;

describe('Tabs: перенос ярлыков', () => {
  const open = (w: number) => { const c = createCore(); c.reset(tabsProgram()); return { c, s: c.layout(w) }; };
  const tabsOf = (s: Scene) => s.nodes.filter((n) => n.role === 'tab');
  const reading = (s: Scene) => [...tabsOf(s)].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x).map((n) => n.label);

  for (const w of [240, 320]) {
    it(`@${w}: в пределах сцены, без пересечений, порядок чтения = порядок вкладок, клик во второй строке`, () => {
      const { c, s } = open(w);
      const tabs = tabsOf(s);
      expect(tabs.map((n) => n.label)).toEqual(LABELS);
      expect(outside(s, w)).toEqual([]);
      for (const a of tabs) for (const b of tabs) {
        if (a === b) continue;
        const apart = a.rect.x + a.rect.w <= b.rect.x + 0.5 || b.rect.x + b.rect.w <= a.rect.x + 0.5 || a.rect.y + a.rect.h <= b.rect.y + 0.5 || b.rect.y + b.rect.h <= a.rect.y + 0.5;
        expect(apart, `${a.label} / ${b.label}`).toBe(true);
      }
      expect(reading(s)).toEqual(LABELS);
      const second = tabs.find((n) => n.rect.y > tabs[0]!.rect.y + 1)!;
      expect(second, 'есть вторая строка').toBeDefined();
      const i = tabs.indexOf(second);
      c.dispatch({ type: 'click', key: second.key });
      const after = c.layout(w);
      expect(tabsOf(after).map((n) => n.props?.active)).toEqual(LABELS.map((_, j) => j === i));
      expect(after.nodes.some((n) => n.props?.text === `body ${i}`)).toBe(true);
    });
  }

  it('@1280: те же ярлыки в одну строку', () => {
    const tabs = tabsOf(open(1280).s);
    const space = 8; // kit-stub: tokens.space
    for (let i = 0; i + 1 < tabs.length; i++) expect(tabs[i + 1]!.rect.x - (tabs[i]!.rect.x + tabs[i]!.rect.w)).toBeCloseTo(space, 1); // gap: 1 токен
    expect(tabs).toHaveLength(8);
    expect(new Set(tabs.map((n) => n.rect.y)).size).toBe(1);
    const one = createCore(); one.reset(tabsProgram(['Overview page']));
    expect(tabs[0]!.rect.h).toBe(tabsOf(one.layout(1280))[0]!.rect.h); // перенос не удваивает высоту ярлыка (align start обходит округление float32 в замере)
  });

  it('стрим посимвольно @320: ключи и примитивы не меняются', () => {
    const p = tabsProgram(LABELS.slice(0, 4));
    expect(streamCheck(p, cut(p, 1), { width: 320 }).viol).toEqual([]);
  });
});

it('outside() ловит нулевой rect (Input в ряду Stack без wrap получает w=0)', () => {
  const c = createCore();
  c.reset('root = Stack([Input("i", "placeholder long text"), Select("s", [SelectItem("a", "A long option label")], "choose a long thing"), Button("Go", @ToAssistant("g"))], "row", "s")');
  expect(outside(c.layout(240), 240).some((p) => p.includes('Input'))).toBe(true);
});

describe('ряды: Buttons переносятся, Tag и Image не ломаются', () => {
  const BTNS = ['Create new workspace', 'Import data', 'Invite teammates'];
  const buttons = `root = Buttons([${BTNS.map((l) => `Button("${l}", @ToAssistant("x"))`).join(', ')}])`;
  const nodes = (p: string, w: number, prim: string) => { const c = createCore(); c.reset(p); const s = c.layout(w); return { s, ns: s.nodes.filter((n) => n.primitive === prim) }; };

  for (const w of [240, 320]) {
    it(`Buttons @${w}: в пределах сцены, однострочные, порядок прежний`, () => {
      const { s, ns } = nodes(buttons, w, 'Button');
      const wide = nodes(buttons, 1280, 'Button').ns;
      expect(outside(s, w)).toEqual([]);
      expect(ns.map((n) => n.label)).toEqual(BTNS);
      expect(ns.map((n) => n.rect.h)).toEqual(wide.map((n) => n.rect.h));
      expect([...ns].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x).map((n) => n.label)).toEqual(BTNS);
    });
  }

  for (const w of [600, 1280]) {
    it(`Tag, Separator, Tag в ряду @${w}: Tag однострочный, как сам по себе`, () => {
      const alone = nodes('root = Stack([Tag("alpha")], "row")', w, 'Tag').ns[0]!.rect;
      const [a] = nodes('root = Stack([Tag("alpha"), Separator(), Tag("b")], "row")', w, 'Tag').ns;
      expect(a!.rect.w).toBe(alone.w);
      expect(a!.rect.h).toBe(alone.h);
    });
  }

  for (const w of [240, 600, 1280]) for (const nb of ['Button("Save changes", @ToAssistant("x"))', 'Tag("Updated yesterday")']) {
    it(`Image + ${nb.slice(0, 6)} @${w}: сосед в пределах сцены, подпись в одну строку`, () => {
      const p = `root = Stack([Image("pic", "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'/%3E"), ${nb}], "row", "s", "start")`;
      const prim = nb.slice(0, 3) === 'But' ? 'Button' : 'Tag';
      const { s, ns } = nodes(p, w, prim);
      expect(outside(s, w)).toEqual([]);
      expect(ns[0]!.rect.h).toBe(nodes(nb.replace(/^/, 'root = '), 1280, prim).ns[0]!.rect.h);
    });
  }
});

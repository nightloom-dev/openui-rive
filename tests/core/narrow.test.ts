// openui_rive-0et.19: на узкой ширине ни один узел сцены не выходит за её край; ярлыки Tabs переносятся на новую строку.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sceneProblems, type Kit, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { createMeasure } from '../../src/modules/web/kit';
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
  delta: `root = Card([Text("number", "$1234567890", "+69.6% vs last month", "metric", "lg"), BoldText("number", "48250.8", "-2.4%", "metric")])`,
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

// b49.18 (найдено фаззером): колонка с Tabs и графиком в ряду без wrap рядом с CardHeader не сжималась и уходила за край
describe('ряд Stack: колонка с Tabs и графиком сжимается', () => {
  const p = `root = Card([Stack([CardHeader("a, b (c) [d]", "Привет, мир"), Stack([Tabs([TabItem("v12", "Party 🎉🚀", [BarChart(["Mon", "Tue", "Wed"], [Series("plain", [6, 0, 11])])]), TabItem("v24", "Party 🎉🚀", [TextContent("x")]), TabItem("v35", "back", [TextContent("y")])])], "column", "s")], "row", "s")])`;
  for (const w of [400, 320]) it(`@${w}: ничто не за краем, ярлыки переносятся`, () => {
    const c = createCore();
    c.reset(p);
    const s = c.layout(w);
    expect(outside(s, w)).toEqual([]);
    expect(new Set(s.nodes.filter((n) => n.role === 'tab').map((n) => n.rect.y)).size).toBeGreaterThan(1);
  });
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

it('outside() ловит нулевой rect (сцена с узлом w=0 собрана вручную)', () => {
  const node = { key: 'k', primitive: 'Input', rect: { x: 0, y: 0, w: 0, h: 40 }, z: 0, props: {} };
  expect(outside({ width: 240, height: 40, nodes: [node] } as Scene, 240).some((p) => p.includes('Input'))).toBe(true);
});

const BP = JSON.parse(read('../../kits/blueprint.metrics.json'));
const KITS: [string, Kit | undefined][] = [['stub', undefined], ['blueprint', { tokens: stubKit().tokens, measure: createMeasure(BP) }]];
const run = (p: string, w: number, kit?: Kit) => { const c = createCore(); if (kit) c.setKit(kit); c.reset(`root = ${p}`); return c.layout(w); };
const prim = (s: Scene, p: string) => s.nodes.filter((n) => n.primitive === p);
const BTN = 'Button("Search", @ToAssistant("s"))';
const SEL = 'Select("s", [SelectItem("a", "Alpha")], "Choose")';
const FIELD_MIN = 8 * 8; // fieldBox: minW 8 единиц, space кита 8

describe('поля в ряду Stack: остаток ряда, минимум, соседи естественной ширины', () => {
  const rows: Record<string, [string, number, number]> = { // программа, полей, кнопок
    search: [`Stack([Input("q", "Search"), ${BTN}], "row")`, 1, 1],
    selbtn: [`Stack([${SEL}, ${BTN}], "row")`, 1, 1],
    two: ['Stack([Input("a", "A"), Input("b", "B")], "row")', 2, 0],
    three: [`Stack([Input("a", "A"), ${SEL}, ${BTN}], "row")`, 2, 1],
  };
  for (const [kn, kit] of KITS) for (const w of [240, 320, 600, 1280]) for (const [name, [p, nf, nb]] of Object.entries(rows)) {
    it(`${name} @${w} ${kn}`, () => {
      const s = run(p, w, kit);
      const fields = [...prim(s, 'Input'), ...prim(s, 'Select')], btns = prim(s, 'Button');
      expect(fields).toHaveLength(nf);
      expect(btns).toHaveLength(nb);
      const natural = btns.length ? prim(run(`Stack([${BTN}], "row")`, w, kit), 'Button')[0]!.rect.w : 0;
      for (const f of fields) expect(f.rect.w).toBeGreaterThanOrEqual(FIELD_MIN - 0.5);
      for (const b of btns) expect(b.rect.w).toBeCloseTo(natural, 1);
      if (nf === 2 && nb === 0) expect(fields[0]!.rect.w).toBeCloseTo(fields[1]!.rect.w, 1); // остаток делится поровну
      expect(outside(s, w)).toEqual([]); // три элемента помещаются и на 240 (64 + 64 + кнопка + 2 gap); длинная кнопка или три Card на 240 — честное переполнение ряда без wrap
      const total = [...fields, ...btns].reduce((a, n) => a + n.rect.w, 0) + 16 * (fields.length + btns.length - 1);
      expect(total).toBeLessThanOrEqual(w + 0.5);
      if (name !== 'two') expect(total).toBeGreaterThanOrEqual(w - 0.5); // поле занимает остаток
    });
  }

  it('длинная кнопка на 240: поле сжимается до минимума, не до нуля (дальше решает wrap ряда)', () => {
    for (const [, kit] of KITS) expect(prim(run('Stack([Input("q", "S"), Button("A very long button label that fills the row", @ToAssistant("s"))], "row")', 240, kit), 'Input')[0]!.rect.w).toBeGreaterThanOrEqual(FIELD_MIN - 0.5);
  });

  it('TextArea, DatePicker и Slider в ряду тоже шире нуля и в пределах сцены', () => {
    for (const f of ['TextArea("t", "T", 3)', 'DatePicker("d", "single")', 'Slider("s", "continuous", 0, 100, 1, [20], "Amt")']) {
      const s = run(`Stack([${f}, ${BTN}], "row")`, 240);
      expect(outside(s, 240), f).toEqual([]);
      expect(s.nodes.find((n) => ['Input', 'Slider'].includes(n.primitive!))!.rect.w).toBeGreaterThanOrEqual(FIELD_MIN - 0.5);
    }
  });

  it('поле в ряду внутри Form и Card: шире нуля, в пределах сцены', () => {
    for (const p of [`Form("f", Buttons([${BTN}]), [FormControl("L", Stack([Input("q", "Search"), ${BTN}], "row"))])`, `Card([Stack([Input("q", "Search"), ${BTN}], "row")])`]) {
      const s = run(p, 240);
      expect(outside(s, 240)).toEqual([]);
      expect(prim(s, 'Input')[0]!.rect.w).toBeGreaterThanOrEqual(FIELD_MIN - 0.5);
    }
  });

  it('поле в колонке, Form и Card: ширина контейнера, высоты прежние (5 / 4 / 9 единиц)', () => {
    for (const [kn, kit] of KITS) for (const w of [240, 600]) {
      const col = run(`Stack([Input("q", "S"), ${SEL}, TextArea("t", "T", 3), Slider("s", "continuous", 0, 100, 1, [20], "A")])`, w, kit);
      const hs = [...prim(col, 'Input'), ...prim(col, 'Select'), ...prim(col, 'Slider')].map((n) => [n.primitive, n.rect.w, n.rect.h]);
      expect(hs, kn).toEqual([['Input', w, 40], ['Input', w, 72], ['Select', w, 40], ['Slider', w, 32]]);
      const form = run(`Form("f", Buttons([${BTN}]), [FormControl("L", Input("q", "S")), FormControl("S", ${SEL})])`, w, kit);
      expect([...prim(form, 'Input'), ...prim(form, 'Select')].map((n) => [n.rect.w, n.rect.h])).toEqual([[w, 40], [w, 40]]);
      const inCard = run('Card([Input("q", "S")])', w, kit);
      expect(prim(inCard, 'Input')[0]!.rect).toMatchObject({ w: w - 32, h: 40 });
      expect(prim(inCard, 'Surface')[0]!.rect.h).toBe(72);
      const tall = run('Stack([Card([Input("q", "S")]), Card([TextContent("a\\n\\nb\\n\\nc\\n\\nd\\n\\ne")])], "row")', w, kit); // колонка растянута по высоте соседом: поле не растёт
      expect(prim(tall, 'Input')[0]!.rect.h).toBe(40);
    }
  });

  it('стрим строки поиска посимвольно @240: ключи и примитивы не меняются', () => {
    const p = `root = Stack([Input("q", "Search"), ${BTN}], "row")`;
    expect(streamCheck(p, cut(p, 1), { width: 240 }).viol).toEqual([]);
  });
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

describe('ряд Stack без wrap: текст не уже слова, Image не уже минимума (0et.64)', () => {
  const IMG = `Image("pic", "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'/%3E")`;
  const IMG_MIN = 4 * 8; // layout.ts IMAGE_MIN: 4 единицы, space 8
  const T = (t: string) => `TextContent("${t}")`;
  const rows: Record<string, string> = {
    texts: `Stack([${T('Internationalization')}, ${T('Responsibilities everywhere')}, ${T('short')}], "row")`,
    txtbtn: `Stack([${T('Configuration management')}, ${BTN}, Button("Cancel", @ToAssistant("y"))], "row")`,
    txtimg: `Stack([${T('Extraordinarily descriptive caption')}, ${IMG}], "row")`,
    imgimg: `Stack([${IMG}, ${IMG}, ${T('Photographs')}], "row")`,
    imgtxts: `Stack([${IMG}, ${T('Configuration')}, ${T('Responsibilities')}], "row")`,
  };
  const word = (kit: Kit | undefined, n: { props: Record<string, unknown> }) =>
    Math.max(...String(n.props.text).split(/\s+/).map((x) => (kit ?? stubKit()).measure(String(n.props.style), x, Infinity).w));
  for (const [kn, kit] of KITS) for (const w of WIDTHS) for (const [name, p] of Object.entries(rows)) {
    it(`${name} @${w} ${kn}`, () => {
      const s = run(p, w, kit);
      const texts = prim(s, 'Text'), imgs = prim(s, 'Image');
      expect(texts.length).toBeGreaterThan(0);
      for (const t of texts) expect(t.rect.w, String(t.props.text)).toBeGreaterThanOrEqual(word(kit, t) - 0.01);
      for (const i of imgs) expect(i.rect.w).toBeGreaterThanOrEqual(IMG_MIN - 0.01);
      if (name === 'txtbtn' && w >= 320) expect(outside(s, w)).toEqual([]); // текст сжат до слова — ряд помещается (на базе Cancel за краем)
    });
  }

  it('подпись рядом с полем: естественная ширина, поле сжимается первым', () => {
    for (const [, kit] of KITS) for (const w of WIDTHS) {
      const lbl = prim(run(`Stack([${T('Your full name here')}], "row")`, w, kit), 'Text')[0]!.rect.w;
      const s = run(`Stack([${T('Your full name here')}, Input("q", "Search")], "row")`, w, kit);
      expect(prim(s, 'Text')[0]!.rect.w).toBeCloseTo(lbl, 2);
      expect(prim(s, 'Input')[0]!.rect.w).toBeGreaterThanOrEqual(FIELD_MIN - 0.5);
    }
  });

  it('колонка и ряд с wrap: текст не сжимается и не растягивается (как на main)', () => {
    for (const [, kit] of KITS) {
      const WRAP = '"row", "m", "start", "start", true';
      const alone = prim(run(`Stack([${T('Internationalization')}], ${WRAP})`, 240, kit), 'Text')[0]!.rect.w; // та же ширина: на 1280 TextContent растянут grown() (0et.52)
      expect(prim(run(`Stack([${T('Internationalization')}, ${T('b')}])`, 240, kit), 'Text')[0]!.rect.w).toBe(240);
      expect(prim(run(`Stack([${T('Internationalization')}, ${IMG}], ${WRAP})`, 240, kit), 'Text')[0]!.rect.w).toBeCloseTo(alone, 2);
    }
  });

  it('слово шире ряда не уходит за край: URL один в ряду, CJK + Button', () => {
    const url = `Stack([${T('https://example.com/a/very/long/path/that/does/not/break/anywhere/at/all/really/long/indeed')}], "row")`;
    const cjk = `Stack([${T('这是一个没有空格的很长的中文句子用来测试换行行为是否正常工作')}, Button("确定", @ToAssistant("x"))], "row")`;
    for (const [, kit] of KITS) {
      expect(outside(run(url, 240, kit), 240)).toEqual([]);
      expect(prim(run(cjk, 320, kit), 'Text')[0]!.rect.w).toBeLessThanOrEqual(320); // как на базе: слово шире ряда рвётся внутри, не вылезает (Button сам вылезает и на базе)
    }
  });

  it('широкий экран: текст рядом с Image не сжимается, пока ряд помещается', () => {
    const p = `Stack([${IMG}, ${T('Sunset over the bay, taken in May')}], "row")`;
    const q = `Stack([${T('Sunset over the bay, taken in May')}], "row")`;
    for (const [, kit] of KITS) for (const w of [720, 1280]) {
      const t = prim(run(p, w, kit), 'Text')[0]!, a = prim(run(q, w, kit), 'Text')[0]!;
      expect(t.rect.w).toBeCloseTo(a.rect.w, 1);
      expect(t.rect.h).toBeCloseTo(a.rect.h, 1);
    }
  });
});

// b49.189: SnippetCardItem на 240 — широкий rhs забирал ряд, lhs с основой 0 (w 0 + grow) получал 0: текст IconText w 0, иконка под rhs
describe('SnippetCardItem @240: широкий rhs не схлопывает lhs', () => {
  const RHS = ['Text("text", "Wide value 1200000 total")', 'BoldText("number", "1200000", "+12.5%", "metric", "lg")',
    'Text("number", "$1234567890", "+69.6% vs last month", "metric", "lg")', 'BoldText("number", "1234567890", "", "text", "lg")'];
  for (const [kn, kit] of KITS) for (const rhs of RHS) it(`${kn}: ${rhs}`, () => {
    const s = run(`SnippetCardItem("s1", IconText(Icon("star"), "info", "m", "Starred long", "12 items", true, "horizontal"), ${rhs})`, 240, kit);
    expect(outside(s, 240)).toEqual([]);
    const m = kit ?? stubKit(), word = (style: string, ws: string[]) => Math.max(...ws.map((x) => m.measure(style, x, Infinity).w));
    const title = s.nodes.find((n) => n.props.text === 'Starred long')!, sub = s.nodes.find((n) => n.props.text === '12 items')!;
    expect(title.rect.w).toBeGreaterThanOrEqual(word('label', ['Starred', 'long', 'items']) - 0.5); // колонка текста не уже самого длинного слова
    expect(sub.rect.w).toBe(title.rect.w);
    const icon = prim(s, 'Icon')[0]!, right = s.nodes.filter((n) => n.key.startsWith('root.2/'));
    expect(icon.rect.x + icon.rect.w).toBeLessThanOrEqual(title.rect.x + 0.5);
    for (const r of right) expect(r.rect.x, r.key).toBeGreaterThanOrEqual(title.rect.x + title.rect.w - 0.5); // rhs правее lhs, без наложения
  });
});

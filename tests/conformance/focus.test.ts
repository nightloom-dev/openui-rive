// AC-3 (SPEC §8.2): стрим формы, ввод и change на середине, дальше чанки до конца — ключ Input, текст, каретка, фокус,
// слайдер и $state не сбрасываются. Основная библиотека (createCore по умолчанию).
import { describe, expect, it } from 'vitest';
import type { Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';

const C2 = 'c2 = FormControl("Level", Slider("level", "continuous", 0, 100, null, null, null, null, $lvl))';
const C3 = 'c3 = FormControl("Search", Input("q", "Search", "text", null, $q))';
// Name/Level/Search появляются раньше остальных полей: на этом месте стрим режется.
const PROGRAM = [
  '$q = ""',
  '$lvl = [10]',
  'root = Stack([form, tail])',
  'form = Form("f", btns, [c1, c2, c3, c4, c5, c6])',
  'btns = Buttons([Button("Send", Action([@ToAssistant("go")]))])',
  'c1 = FormControl("Name", Input("name", "Your name"))',
  C2,
  C3,
  'c4 = FormControl("Email", Input("email", "Email address", "email"))',
  'c5 = FormControl("Notes", TextArea("notes", "Notes text"))',
  'c6 = FormControl("City", Input("city", "City name"))',
  'tail = TextContent("the end")',
  '',
].join('\n');

const byPlaceholder = (s: Scene, p: string) => s.nodes.find((n) => n.primitive === 'Input' && n.props.placeholder === p);
const real = (s: Scene) => s.nodes.filter((n) => n.primitive !== 'Ghost').map((n) => n.key);

describe('AC-3: фокус и ввод переживают стрим', () => {
  for (const size of [1, 7, 23]) {
    it(`чанки по ${size}`, () => {
      const core = createCore();
      const chunks = Array.from({ length: Math.ceil(PROGRAM.length / size) }, (_, i) => PROGRAM.slice(i * size, (i + 1) * size));
      let acted: { input: string; slider: string; bound?: string } | undefined;
      let sent = '';
      let prev = new Set<string>();
      let after = 0;
      const verify = (s: Scene) => {
        const a = acted!;
        const input = s.nodes.find((n) => n.key === a.input);
        expect(input, 'узел Input не пропал').toBeDefined();
        expect(input!.props).toMatchObject({ text: 'hello', caret: 3 });
        expect(core.focusedKey()).toBe(a.input);
        expect(s.nodes.find((n) => n.key === a.slider)!.props.value).toBe(0.5);
        expect(core.state()).toMatchObject({ $lvl: [50], ...(a.bound && { $q: 'abc' }) });
        if (a.bound) expect(s.nodes.find((n) => n.key === a.bound)!.props).toMatchObject({ text: 'abc', caret: 1 });
        const keys = new Set(real(s));
        for (const k of prev) expect(keys.has(k), `ключ ${k} пропал`).toBe(true);
        prev = keys;
      };
      for (const chunk of chunks) {
        core.push(chunk);
        sent += chunk;
        const s = core.layout(360);
        if (!acted) {
          const input = byPlaceholder(s, 'Your name');
          const slider = s.nodes.find((n) => n.primitive === 'Slider');
          if (!input || !slider || !sent.includes(`${C2}\n`)) continue; // BUG openui_rive-0et.20: привязка, пришедшая после ввода, стирает введённое; до закрытия бага вводим в законченный оператор (см. it.fails ниже)
          core.dispatch({ type: 'focus', key: input.key });
          core.dispatch({ type: 'input', key: input.key, value: 'hello', caret: 3 });
          core.dispatch({ type: 'change', key: slider.key, value: 0.5 });
          acted = { input: input.key, slider: slider.key };
        } else if (!acted.bound && sent.includes(`${C3}\n`)) { // BUG openui_rive-0et.20 (то же для привязки $q)
          const bound = byPlaceholder(s, 'Search')!;
          expect(byPlaceholder(s, 'City name'), 'ввод должен быть на середине стрима').toBeUndefined();
          core.dispatch({ type: 'input', key: bound.key, value: 'abc', caret: 1 });
          acted.bound = bound.key;
        } else after++;
        verify(core.layout(360));
      }
      expect(acted, 'Input и Slider появились в сцене').toBeDefined();
      core.end();
      verify(core.layout(360));
      expect(after, 'после ввода были чанки').toBeGreaterThan(3);
      expect(byPlaceholder(core.layout(360), 'City name')).toBeDefined(); // программа дошла до конца
      expect(core.errors()).toEqual([]);
    });
  }
});

// Известные падения (K7: ввод посреди стрима не теряется). Предусловия проверяются прогоном без it.fails; снять it.fails вместе с исправлением.
describe('BUG openui_rive-0et.20: привязка, пришедшая после ввода', () => {
  it.fails('BUG openui_rive-0et.20: Input — текст и каретка сохраняются, $q получает введённое', () => {
    const core = createCore();
    core.push('$q = ""\nroot = Stack([search])\nsearch = Input("q", "Search"');
    const before = byPlaceholder(core.layout(360), 'Search')!;
    core.dispatch({ type: 'input', key: before.key, value: 'hello', caret: 3 });
    core.push(', "text", null, $q)\n');
    core.end();
    const node = byPlaceholder(core.layout(360), 'Search')!;
    expect(node.key).toBe(before.key);
    expect(node.props).toMatchObject({ text: 'hello', caret: 3 });
    expect(core.state()).toMatchObject({ $q: 'hello' });
  });
  it.fails('BUG openui_rive-0et.20: Slider в Form — значение не откатывается к $lvl', () => {
    const core = createCore();
    core.push('$lvl = [10]\nroot = Stack([form])\nform = Form("f", btns, [c])\nbtns = Buttons([Button("Send", Action([@ToAssistant("go")]))])\n' +
      'c = FormControl("Level", Slider("level", "continuous", 0, 100, null, null, null, null, ');
    const before = core.layout(360).nodes.find((n) => n.primitive === 'Slider')!;
    core.dispatch({ type: 'change', key: before.key, value: 0.5 });
    core.push('$lvl))\n');
    core.end();
    const node = core.layout(360).nodes.find((n) => n.primitive === 'Slider')!;
    expect(node.key).toBe(before.key);
    expect(node.props.value).toBe(0.5);
    expect(core.state()).toMatchObject({ $lvl: [50] });
  });
});

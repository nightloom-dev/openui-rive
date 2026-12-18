// Streaming a form with input and change events mid-stream, followed by remaining chunks to completion:
// Input key, text, caret, focus, slider value, and $state must survive without resetting (default library via createCore).
import { describe, expect, it } from 'vitest';
import type { Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';

const C2 = 'c2 = FormControl("Level", Slider("level", "continuous", 0, 100, null, null, null, null, $lvl))';
const C3 = 'c3 = FormControl("Search", Input("q", "Search", "text", null, $q))';
// Name/Level/Search appear before the remaining fields: the stream is exercised mid-way at this point.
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

describe('focus and input survive streaming', () => {
  for (const size of [1, 7, 23]) {
    it(`chunks of ${size}`, () => {
      const core = createCore();
      const chunks = Array.from({ length: Math.ceil(PROGRAM.length / size) }, (_, i) => PROGRAM.slice(i * size, (i + 1) * size));
      let acted: { input: string; slider: string; bound?: string } | undefined;
      let sent = '';
      let prev = new Set<string>();
      let after = 0;
      const verify = (s: Scene) => {
        const a = acted!;
        const input = s.nodes.find((n) => n.key === a.input);
        expect(input, 'Input node must remain in scene').toBeDefined();
        expect(input!.props).toMatchObject({ text: 'hello', caret: 3 });
        expect(core.focusedKey()).toBe(a.input);
        expect(s.nodes.find((n) => n.key === a.slider)!.props.value).toBe(0.5);
        expect(core.state()).toMatchObject({ ...(sent.includes(`${C2}\n`) && { $lvl: [50] }), ...(a.bound && { $q: 'abc' }) }); // binding arrives after user input — $lvl updates once the binding arrives
        if (a.bound) expect(s.nodes.find((n) => n.key === a.bound)!.props).toMatchObject({ text: 'abc', caret: 1 });
        const keys = new Set(real(s));
        for (const k of prev) expect(keys.has(k), `key ${k} disappeared`).toBe(true);
        prev = keys;
      };
      for (const chunk of chunks) {
        core.push(chunk);
        sent += chunk;
        const s = core.layout(360);
        if (!acted) {
          const input = byPlaceholder(s, 'Your name');
          const slider = s.nodes.find((n) => n.primitive === 'Slider');
          if (!input || !slider || !sent.includes('0, 100,')) continue; // Slider value is normalized against max; wait until max (100) has finished streaming
          core.dispatch({ type: 'focus', key: input.key });
          core.dispatch({ type: 'input', key: input.key, value: 'hello', caret: 3 });
          core.dispatch({ type: 'change', key: slider.key, value: 0.5 });
          acted = { input: input.key, slider: slider.key };
        } else if (!acted.bound && sent.includes(`${C3}\n`)) {
          const bound = byPlaceholder(s, 'Search')!;
          expect(byPlaceholder(s, 'City name'), 'input must happen mid-stream').toBeUndefined();
          core.dispatch({ type: 'input', key: bound.key, value: 'abc', caret: 1 });
          acted.bound = bound.key;
        } else after++;
        verify(core.layout(360));
      }
      expect(acted, 'Input and Slider appeared in the scene').toBeDefined();
      core.end();
      verify(core.layout(360));
      expect(after, 'chunks arrived after input').toBeGreaterThan(3);
      expect(byPlaceholder(core.layout(360), 'City name')).toBeDefined(); // program reached the end
      expect(core.errors()).toEqual([]);
    });
  }
});

describe('binding arriving after user input', () => {
  it('Input: binding after input preserves text and caret, and writes entered value to $q', () => {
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
  it('Slider in Form: binding after input does not revert value to $lvl', () => {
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

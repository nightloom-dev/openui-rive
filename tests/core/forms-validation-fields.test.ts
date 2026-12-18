import { describe, expect, it } from 'vitest';
import type { Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { cut, streamCheck } from './ac4';

const R = '{required: true}';
const fields: Record<string, string> = {
  Select: `Select("sel", [SelectItem("a", "Alpha"), SelectItem("b", "Beta")], "Pick", ${R})`,
  CheckBoxGroup: `CheckBoxGroup("cbg", [CheckBoxItem("One", "", "o"), CheckBoxItem("Two", "", "t")], ${R})`,
  RadioGroup: `RadioGroup("rg", [RadioItem("Red", "", "r"), RadioItem("Blue", "", "b")], null, ${R})`,
  Chips: `Chips("ch", "multiple", [ChipItem("x", "Xray"), ChipItem("y", "Yankee")], ${R})`,
  OptionCards: `OptionCards("oc", "single", [OptionCard("p", "Plan P"), OptionCard("q", "Plan Q")], ${R})`,
  Slider: 'Slider("sl", "continuous", 0, 10, 1, [2], "Vol", {min: 5})',
};
const prog = (k: string) => `root = Form("f", Buttons([Button("Send", @ToAssistant("go"))]), [FormControl("F", ${fields[k]})])\n`;
const errors = (s: Scene) => s.nodes.filter((n) => n.primitive === 'Text' && n.props.tone === 'negative').map((n) => n.props.text);
// label to click to make each field valid
const fix: Record<string, string> = { Select: 'Beta', CheckBoxGroup: 'One', RadioGroup: 'Red', Chips: 'Xray', OptionCards: 'Plan P' };

describe('validation rules on remaining form fields', () => {
  for (const k of Object.keys(fields)) {
    it(`${k}: submit is blocked, error is shown, clears after fixing`, () => {
      const c = createCore();
      const got: unknown[] = [];
      c.onHostAction((a) => got.push(a));
      c.reset(prog(k));
      const at = (l: string) => c.layout(400).nodes.find((n) => n.label === l)!.key;
      expect(errors(c.layout(400))).toEqual([]);
      c.dispatch({ type: 'click', key: at('Send') });
      expect(got).toEqual([]);
      expect(errors(c.layout(400))).toHaveLength(1);
      if (k === 'Select') {
        expect(c.layout(400).nodes.find((n) => n.primitive === 'Select')!.props.invalid).toBe(true);
        c.dispatch({ type: 'click', key: at('Pick') });
      }
      if (k === 'Slider') c.dispatch({ type: 'change', key: at('Vol'), value: 0.8 });
      else c.dispatch({ type: 'click', key: at(fix[k]!) });
      expect(errors(c.layout(400))).toEqual([]);
      if (k === 'Select') expect(c.layout(400).nodes.find((n) => n.primitive === 'Select')!.props.invalid).toBe(false);
      c.dispatch({ type: 'click', key: at('Send') });
      expect(got).toHaveLength(1);
    });
    it(`${k}: char-by-char stream has 0 violations`, () => {
      expect(streamCheck(prog(k), cut(prog(k), 1)).viol).toEqual([]);
    });
  }
  it('group required rule shows "At least one option is required"; defaultChecked counts as selected', () => {
    const c = createCore();
    c.reset(prog('CheckBoxGroup'));
    c.dispatch({ type: 'click', key: c.layout(400).nodes.find((n) => n.label === 'Send')!.key });
    expect(errors(c.layout(400))).toEqual(['At least one option is required']);
    const d = createCore();
    d.reset(prog('CheckBoxGroup').replace('CheckBoxItem("One", "", "o")', 'CheckBoxItem("One", "", "o", true)'));
    d.dispatch({ type: 'click', key: d.layout(400).nodes.find((n) => n.label === 'Send')!.key });
    expect(errors(d.layout(400))).toEqual([]);
  });
});

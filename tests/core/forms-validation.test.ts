import { describe, expect, it } from 'vitest';
import type { Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { stubKit } from '../../src/modules/core/layout/index';
import { cut, streamCheck } from './ac4';

const PROG = `root = Form("f", Buttons([Button("Send", @ToAssistant("go"))]), [
  FormControl("Email", Input("email", "em", "email", {required: true, email: true}), "Work address"),
  FormControl("Name", Input("name", "nm", "text", {required: true, minLength: 3, maxLength: 20}))
])
`;
const keyOf = (s: Scene, label: string) => s.nodes.find((n) => n.label === label)!.key;
const input = (n: string) => (s: Scene) => s.nodes.find((x) => x.primitive === 'Input' && x.label === n)!;
const errors = (s: Scene) => s.nodes.filter((n) => n.primitive === 'Text' && n.props.tone === 'negative').map((n) => n.props.text);
function setup() {
  const c = createCore();
  const got: unknown[] = [];
  c.onHostAction((a) => got.push(a));
  c.reset(PROG);
  const type = (label: string, value: string) => c.dispatch({ type: 'input', key: input(label)(c.layout(400)).key, value, caret: value.length });
  const blur = (label: string) => c.dispatch({ type: 'blur', key: input(label)(c.layout(400)).key });
  return { c, got, type, blur };
}

describe('form validation', () => {
  it('pristine form has no errors; error appears after blur and clears once fixed', () => {
    const { c, type, blur } = setup();
    expect(errors(c.layout(400))).toEqual([]);
    expect(input('em')(c.layout(400)).props.invalid).toBe(false);
    type('em', 'bad');
    expect(errors(c.layout(400))).toEqual([]); // untouched
    blur('em');
    expect(errors(c.layout(400))).toEqual(['Please enter a valid email']);
    expect(input('em')(c.layout(400)).props.invalid).toBe(true);
    expect(input('nm')(c.layout(400)).props.invalid).toBe(false);
    expect(c.layout(400).nodes.some((n) => n.props.text === 'Work address')).toBe(true); // hint remains below field, error below hint
    type('em', 'a@b.co'); // typing in touched field revalidates
    expect(errors(c.layout(400))).toEqual([]);
    expect(c.layout(400).nodes.some((n) => n.props.text === 'Work address')).toBe(true);
  });
  it('required and minLength rules', () => {
    const { c, type, blur } = setup();
    blur('em');
    expect(errors(c.layout(400))).toEqual(['This field is required']);
    type('nm', 'ab');
    blur('nm');
    expect(errors(c.layout(400))).toHaveLength(2);
    type('nm', 'abc');
    expect(errors(c.layout(400))).toHaveLength(1);
  });
  it('invalid submit blocks action and shows all errors; valid form submits', () => {
    const { c, got, type } = setup();
    const click = () => c.dispatch({ type: 'click', key: keyOf(c.layout(400), 'Send') });
    click();
    expect(got).toEqual([]);
    expect(errors(c.layout(400))).toHaveLength(2);
    type('em', 'a@b.co');
    type('nm', 'abc');
    expect(errors(c.layout(400))).toEqual([]);
    click();
    expect(got).toHaveLength(1);
  });
  it('Enter (submit) is also blocked on invalid form', () => {
    const { c, got } = setup();
    c.dispatch({ type: 'submit', key: input('em')(c.layout(400)).key });
    expect(got).toEqual([]);
    expect(errors(c.layout(400))).toHaveLength(2);
  });
  it('kit hot-swap preserves validation errors', () => {
    const { c, blur } = setup();
    blur('em');
    c.setKit(stubKit());
    expect(errors(c.layout(400))).toEqual(['This field is required']);
  });
  it('char-by-char stream: 0 violations', () => {
    expect(streamCheck(PROG, cut(PROG, 1)).viol).toEqual([]);
  });
  const form = (btns: string, fields = 'FormControl("Email", Input("email", "em", "text", {required: true}, $em))') =>
    `$em = "x"\n$flag = false\nroot = Form("f", Buttons([${btns}]), [${fields}])\n`;
  const run = (prog: string) => {
    const c = createCore();
    const got: { action: string }[] = [];
    c.onHostAction((a) => got.push(a));
    c.reset(prog);
    const clear = () => c.dispatch({ type: 'input', key: input('em')(c.layout(400)).key, value: '', caret: 0 });
    const click = (l: string) => c.dispatch({ type: 'click', key: keyOf(c.layout(400), l) });
    return { c, got, clear, click };
  };
  it('invalid form: @Reset, @Set, @OpenUrl and secondary buttons still run; primary @ToAssistant is blocked', () => {
    const p = form('Button("Clear", @Reset($em), "secondary"), Button("Link", @OpenUrl("https://x.io"), "tertiary"), Button("T", @Set($flag, true)), Button("Sec", @ToAssistant("s"), "secondary"), Button("Go", @ToAssistant("go"))');
    const a = run(p);
    a.clear();
    a.click('Go');
    expect(a.got).toEqual([]);
    a.click('Link');
    expect(a.got.map((x) => x.action)).toEqual(['OpenUrl']);
    a.click('T');
    expect(a.c.state()).toMatchObject({ $flag: true });
    a.click('Sec');
    expect(a.got.map((x) => x.action)).toEqual(['OpenUrl', 'ToAssistant']);
    a.click('Clear');
    expect(a.c.state()).toMatchObject({ $em: 'x' });
  });
  it('null action does not crash dispatch: primary blocked on invalid form, secondary and standalone work as before', () => {
    const out = run('root = Stack([b])\nb = Button("Nul", null)\n');
    out.click('Nul');
    expect(out.c.errors()).toEqual([]);
    const a = run(form('Button("Cancel", null, "secondary"), Button("Nul", null)'));
    a.clear();
    a.click('Nul');
    expect(errors(a.c.layout(400))).toHaveLength(1); // form validated: field error displayed
    a.click('Cancel');
    expect(a.c.errors()).toEqual([]);
    // clicking with null action sends label via ToAssistant; secondary buttons are not blocked
    expect([out.got, a.got].map((g) => g.map((x) => x.action))).toEqual([['ToAssistant'], ['ToAssistant']]);
  });
  it('@Reset clears touched state: form becomes pristine and next blur shows error again', () => {
    const { c, click } = run(form('Button("Clear", @Reset($em), "secondary")').replace('$em = "x"', '$em = ""'));
    const key = () => input('em')(c.layout(400)).key;
    c.dispatch({ type: 'input', key: key(), value: 'ok', caret: 2 });
    c.dispatch({ type: 'blur', key: key() });
    expect(errors(c.layout(400))).toEqual([]);
    click('Clear'); // field is empty and required again, but untouched
    expect(errors(c.layout(400))).toEqual([]);
    expect(input('em')(c.layout(400)).props.invalid).toBe(false);
    c.dispatch({ type: 'blur', key: key() });
    expect(errors(c.layout(400))).toHaveLength(1);
  });
  it('patching a new field at the front keeps error on the original field', () => {
    const f = (x: string) => `root = Form("f", Buttons([Button("Send", @ToAssistant("go"))]), [${x}FormControl("Name", Input("name", "nm", "text", {required: true})), FormControl("Email", Input("email", "em", "text", {required: true}))])\n`;
    const c = createCore();
    c.reset(f(''));
    c.dispatch({ type: 'blur', key: input('nm')(c.layout(400)).key });
    c.applyPatch(f('FormControl("Nick", Input("nick", "nk", "text", {required: true})), '), true);
    const s = c.layout(400);
    expect(['nk', 'nm', 'em'].map((l) => input(l)(s).props.invalid)).toEqual([false, true, false]);
  });
  it('stream: input and blur before rules arrive preserve hint', () => {
    const prog = 'root = Form("f", Buttons([Button("Send", @ToAssistant("go"))]), [FormControl("Name", nm, "Your name")])\nnm = Input("name", "nm", "text", {required: true, minLength: 3})\n';
    for (const n of [1, 7]) {
      let done = false;
      const r = streamCheck(prog, cut(prog, n), { afterPush: (c) => {
        const k = !done && c.layout(400).nodes.find((x) => x.label === 'nm')?.key;
        if (!k) return;
        done = true;
        c.dispatch({ type: 'input', key: k, value: 'ab', caret: 2 });
        c.dispatch({ type: 'blur', key: k });
      } });
      expect(r.viol).toEqual([]);
    }
  });
  it('empty plan (@Reset() with no targets) skips validation while null is validated', () => {
    const a = run(form('Button("Nop", @Reset())'));
    a.clear();
    a.click('Nop');
    expect(a.c.errors()).toEqual([]);
    expect(errors(a.c.layout(400))).toEqual([]); // fields stay untouched
  });
  it('blur before binding streams in: touched state migrates with the field', () => {
    const f = (b: string) => `root = Form("f", Buttons([Button("Send", @ToAssistant("go"))]), [FormControl("Email", Input("email", "em", "text", {required: true}${b}))])\n`;
    const c = createCore();
    c.reset('$em = ""\n' + f(''));
    c.dispatch({ type: 'blur', key: input('em')(c.layout(400)).key });
    c.applyPatch('$em = ""\n' + f(', $em'), true);
    expect(errors(c.layout(400))).toEqual(['This field is required']);
  });
  it('fields without name or binding do not share touched state', () => {
    const c = createCore();
    c.reset('root = Form("f", Buttons([Button("Send", @ToAssistant("go"))]), [FormControl("A", Input("", "aa", "text", {required: true})), FormControl("B", Input("", "bb", "text", {required: true}))])\n');
    c.dispatch({ type: 'blur', key: input('aa')(c.layout(400)).key });
    const s = c.layout(400);
    expect(['aa', 'bb'].map((l) => input(l)(s).props.invalid)).toEqual([true, false]);
  });
});

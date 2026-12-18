import { describe, expect, it } from 'vitest';
import type { Core, Scene, SceneNode } from '../../src/contracts/index';
import { createCore } from '../../src/index';
import { streamCheck } from './ac4';

// Ввод посреди стрима не теряется (K7, AC-3/AC-17, egl.7): значение поля живёт по componentId — name дописывается, приходит ссылкой, привязка приходит позже ввода.
const FORM = (field: string, tail = '') =>
  `root = Stack([f, t])\nf = Form("f", Buttons([Button("Go", @ToAssistant("go"))]), [FormControl("A", ${field})])\nt = TextContent("tail")\n${tail}`;
const byPrim = (p: string) => (s: Scene) => s.nodes.find((n) => n.primitive === p);
const typeIn = (c: Core, n: SceneNode) => { c.dispatch({ type: 'focus', key: n.key }); c.dispatch({ type: 'input', key: n.key, value: 'hello', caret: 5 }); };
const inputDone = (n: SceneNode) => n.props.text === 'hello' && n.props.caret === 5;
const toggleDone = (n: SceneNode) => n.props.checked === true;
const click = (c: Core, n: SceneNode) => c.dispatch({ type: 'click', key: n.key });

interface Case {
  name: string; prog: string; find: (s: Scene) => SceneNode | undefined;
  act: (c: Core, n: SceneNode) => void; done: (n: SceneNode) => boolean;
  /** Префиксы до этого индекса не считаются потерей (ponytail: Slider с дописываемым max пересчитывает значение). */
  from?: number;
}
const slider = (p: string) => ({ find: byPrim('Slider'), act: (c: Core, n: SceneNode) => c.dispatch({ type: 'change', key: n.key, value: 0.5 }), done: (n: SceneNode) => n.props.value === 0.5, from: p.indexOf('100') + 4 });
const SL = (b = '') => FORM(`Slider("level", "continuous", 0, 100${b})`);
const grp = (field: string, prim = 'Toggle'): Pick<Case, 'prog' | 'find' | 'act' | 'done'> =>
  ({ prog: FORM(field), find: (s) => s.nodes.find((n) => n.primitive === prim), act: click, done: prim === 'Tag' ? (n) => n.props.tone === 'accent' : toggleDone });
const CASES: Case[] = [
  { name: 'Input: только name', prog: FORM('Input("email")'), find: byPrim('Input'), act: typeIn, done: inputDone },
  { name: 'Input: name и аргументы', prog: FORM('Input("email", "Mail", "text")'), find: byPrim('Input'), act: typeIn, done: inputDone },
  { name: 'Input: name ссылкой', prog: FORM('Input(nm, "Mail")', 'nm = "email"\n'), find: byPrim('Input'), act: typeIn, done: inputDone },
  { name: 'Input: привязка $mail', prog: '$mail = ""\n' + FORM('Input("mail", "Mail", "text", null, $mail)'), find: byPrim('Input'), act: typeIn, done: inputDone },
  { name: 'TextArea', prog: FORM('TextArea("notes", "Notes", 3)'), find: byPrim('Input'), act: typeIn, done: inputDone },
  { name: 'DatePicker', prog: FORM('DatePicker("date", "single")'), find: byPrim('Input'), act: typeIn, done: inputDone },
  { name: 'Select', prog: FORM('Select("pick", [SelectItem("a", "A")], "Pick")'), find: byPrim('Select'),
    act: (c, n) => { click(c, n); const m = c.layout(400).nodes.find((x) => x.primitive === 'MenuItem'); if (m) click(c, m); }, done: (n) => n.props.label === 'A' },
  { name: 'Slider', prog: SL(), ...slider(SL()) },
  { name: 'Slider: привязка $lvl', prog: '$lvl = [10]\n' + SL(', 1, null, null, null, $lvl'), ...slider('$lvl = [10]\n' + SL(', 1, null, null, null, $lvl')) },
  { name: 'CheckBoxGroup', ...grp('CheckBoxGroup("g", [CheckBoxItem("Agree", "", "a"), CheckBoxItem("Two", "", "b")])') },
  { name: 'RadioGroup', ...grp('RadioGroup("r", [RadioItem("X", "", "x"), RadioItem("Y", "", "y")])') },
  { name: 'SwitchGroup', ...grp('SwitchGroup("w", [SwitchItem("S1", "", "s1"), SwitchItem("S2", "", "s2")])') },
  { name: 'Chips', ...grp('Chips("c", "multiple", [ChipItem("p", "P"), ChipItem("q", "Q")])', 'Tag') },
  { name: 'OptionCards', ...grp('OptionCards("o", "single", [OptionCard("p", "Pt"), OptionCard("q", "Qt")])') },
];

describe('ввод и выбор посреди стрима: на каждом префиксе, где действие сработало, значение и ключ доживают до конца', () => {
  for (const k of CASES) {
    it(k.name, () => {
      let hit = 0, seen = 0;
      for (let i = 1; i <= k.prog.length; i++) {
        const c = createCore();
        c.push(k.prog.slice(0, i));
        const before = k.find(c.layout(400));
        if (!before) continue;
        seen++;
        k.act(c, before);
        const now = k.find(c.layout(400))!;
        if (!k.done(now)) continue;
        hit++;
        c.push(k.prog.slice(i));
        c.end();
        const last = k.find(c.layout(400))!;
        expect(last.key, `ключ @${i}`).toBe(before.key);
        if (i >= (k.from ?? 0)) expect(k.done(last), `потеряно @${i}: ${JSON.stringify(k.prog.slice(Math.max(0, i - 15), i))}`).toBe(true);
        if (k.find === byPrim('Input')) expect(c.focusedKey(), `фокус @${i}`).toBe(before.key);
      }
      expect(hit, 'действие срабатывало').toBeGreaterThan(0);
      if (k.find === byPrim('Input') || k.find === byPrim('Select') || k.find === byPrim('Slider')) expect(hit, 'обработчик на каждом префиксе, где узел виден').toBe(seen);
    });
    it(`${k.name}: streamCheck — 0 нарушений AC-4`, () => {
      expect(streamCheck(k.prog, [...k.prog], { elements: true }).viol).toEqual([]);
    });
  }
});

describe('состояние формы после end()', () => {
  const sent = (prog: string, split: number) => {
    const c = createCore();
    const got: { event?: { formState?: Record<string, unknown> } }[] = [];
    c.onHostAction((a) => got.push(a as never));
    c.push(prog.slice(0, split));
    typeIn(c, byPrim('Input')(c.layout(400))!);
    c.push(prog.slice(split));
    c.end();
    click(c, byPrim('Button')(c.layout(400))!);
    return { c, got };
  };
  it('значение — под финальным name, без мусорных ключей недописанных имён', () => {
    const prog = FORM('Input("email", "Mail")');
    const { got } = sent(prog, prog.indexOf('"email"') + 3);
    expect(got).toHaveLength(1);
    expect(got[0]!.event!.formState).toEqual({ f: { email: { value: 'hello', componentType: 'input' } } });
  });
  it('name ссылкой: старое место очищено', () => {
    const prog = FORM('Input(nm, "Mail")', 'nm = "email"\n');
    let at = 1;
    for (; at < prog.length; at++) { const c = createCore(); c.push(prog.slice(0, at)); if (byPrim('Input')(c.layout(400))) break; }
    const { got } = sent(prog, at);
    expect(got[0]!.event!.formState).toEqual({ f: { email: { value: 'hello', componentType: 'input' } } });
  });
  it('привязка после ввода: $q получает введённое, в форме мусора нет', () => {
    const c = createCore();
    c.push('$q = ""\nroot = Stack([search])\nsearch = Input("q", "Search"');
    const n = byPrim('Input')(c.layout(400))!;
    typeIn(c, n);
    c.push(', "text", null, $q)\n');
    c.end();
    expect(byPrim('Input')(c.layout(400))!.props).toMatchObject({ text: 'hello', caret: 5 }); // layout переносит значение в привязку
    expect(c.state()).toEqual({ $q: 'hello' });
  });
  it('привязка с непустым значением: введённое до привязки переносится (важнее объявленного), без привязки — как на базе', () => {
    const c = createCore();
    c.push('$q = "init"\nroot = Stack([search])\nsearch = Input("q", "Search"');
    typeIn(c, byPrim('Input')(c.layout(400))!);
    c.push(', "text", null, $q)\n');
    c.end();
    c.layout(400);
    expect(c.state()).toMatchObject({ $q: 'hello' });
    const d = createCore(); // привязка объявлена и пришла до ввода — значение привязки не трогается
    d.reset('$q = "init"\nroot = Stack([search])\nsearch = Input("q", "Search", "text", null, $q)\n');
    expect(byPrim('Input')(d.layout(400))!.props.text).toBe('init');
    expect(d.state()).toMatchObject({ $q: 'init' });
  });
  it('batch: программа целиком + end — как раньше', () => {
    const c = createCore();
    c.reset(FORM('Input("email", "Mail")'));
    typeIn(c, byPrim('Input')(c.layout(400))!);
    expect(byPrim('Input')(c.layout(400))!.props).toMatchObject({ text: 'hello', caret: 5 });
  });
  it('reset: ввод прошлой программы не всплывает в новой', () => {
    const c = createCore();
    c.push(FORM('Input("em'));
    typeIn(c, byPrim('Input')(c.layout(400))!);
    c.reset(FORM('Input("email", "Mail")'));
    expect(byPrim('Input')(c.layout(400))!.props.text).toBe('');
  });
});

describe('перенос не трогает чужие данные и обновляет других читателей', () => {
  const stream = (prog: string, c = createCore()) => { for (const ch of prog) { c.push(ch); c.layout(400); } c.end(); c.layout(400); return c; };
  const batch = (prog: string) => { const c = createCore(); c.reset(prog); c.layout(400); return c; };
  const clean = (st: Record<string, unknown>) => Object.fromEntries(Object.entries(st).filter(([, v]) => v !== undefined));
  const input = (c: Core) => byPrim('Input')(c.layout(400))!;
  const texts = (c: Core) => c.layout(400).nodes.filter((n) => n.primitive === 'Text').map((n) => n.props.text);

  it('(а, е) стрим без ввода: объявленные $q, $qq не переезжают, как в batch', () => {
    const prog = '$q = "init"\n$qq = ""\nroot = Stack([TextContent($q), Input("x", "S", "text", null, $qq)])\n';
    const c = stream(prog);
    expect(clean(c.state())).toEqual(clean(batch(prog).state()));
    expect(clean(c.state())).toEqual({ $q: 'init', $qq: '' });
    expect(input(c).props.text).toBe('');
  });
  it('(б) чужое поле, привязка которого в потоке проходит через `$q`, не забирает значение пользователя', () => {
    const prog = '$q = ""\n$qq = ""\nroot = Stack([a, b])\na = Input("a", "A", "text", null, $q)\nb = Input("b", "B", "text", null, $qq)\n';
    const at = prog.indexOf('$qq)');
    const c = createCore();
    c.push(prog.slice(0, at + 2));
    typeIn(c, byPrim('Input')(c.layout(400))!);
    c.push(prog.slice(at + 2));
    c.end();
    c.layout(400);
    expect(clean(c.state())).toEqual({ $q: 'hello', $qq: '' });
  });
  it('(в) патч без ввода: $a, $b не переезжают', () => {
    const c = createCore();
    c.reset('$a = "A0"\n$b = "B0"\nroot = Stack([s, t])\ns = Input("q", "S", "text", null, $a)\nt = TextContent($a)\n');
    c.layout(400);
    c.applyPatch('s = Input("q", "S", "text", null, $b)\n', true);
    expect(input(c).props.text).toBe('B0');
    expect(c.state()).toEqual({ $a: 'A0', $b: 'B0' });
  });
  it('(г) патч после ввода: введённое остаётся в $a, объявленная $b не затёрта', () => {
    const c = createCore();
    c.reset('$a = "A0"\n$b = "B0"\nroot = Stack([s, t])\ns = Input("q", "S", "text", null, $a)\nt = TextContent($a)\n');
    typeIn(c, input(c));
    c.layout(400);
    c.applyPatch('s = Input("q", "S", "text", null, $b)\n', true);
    expect(input(c).props.text).toBe('B0');
    expect(c.state()).toEqual({ $a: 'hello', $b: 'B0' });
    expect(texts(c)).toContain('hello');
  });
  it('(д) обрывок идентификатора: $ma → $mail, ввод доезжает, ключей-обрывков с данными нет', () => {
    const prog = '$mail = ""\nroot = Stack([Input("email", "E", "text", null, $mail)])\n';
    const at = prog.indexOf('$mail)') + 3; // `$ma`
    const d = createCore();
    d.push(prog.slice(0, at));
    typeIn(d, input(d));
    d.push(prog.slice(at));
    d.end();
    expect(input(d).props.text).toBe('hello');
    expect(clean(d.state())).toEqual({ $mail: 'hello' });
  });
  it('(ж) reset: карты сброшены — прошлая программа не переносит значение в новую', () => {
    const c = createCore();
    c.reset('$q = ""\nroot = Stack([s])\ns = Input("q", "S", "text", null, $q)\n');
    typeIn(c, input(c));
    c.layout(400);
    c.reset('$q = "x"\nroot = Stack([s, t])\ns = Input("q", "S", "text", null, $r)\nt = TextContent($q)\n');
    c.layout(400);
    expect(clean(c.state())).toEqual({ $q: 'x', $r: null });
  });
  it('(з) новое место непусто: B дописывает name до «dup», значение A не затирается', () => {
    const prog = 'root = Form("f", Buttons([Button("Go")]), [FormControl("A", Input("dup", "A")), FormControl("B", Input("dup", "B"))])\n';
    const at = prog.indexOf('Input("dup", "B")') + 'Input("du'.length;
    const c = createCore();
    c.push(prog.slice(0, at));
    const [a, b] = c.layout(400).nodes.filter((n) => n.primitive === 'Input');
    c.dispatch({ type: 'input', key: a!.key, value: 'mine', caret: 4 });
    c.dispatch({ type: 'input', key: b!.key, value: 'x', caret: 1 });
    c.push(prog.slice(at));
    c.end();
    expect(c.layout(400).nodes.find((n) => n.key === a!.key)!.props.text).toBe('mine');
  });
  it('(к) $email / $emailConfirm: ввод в одно поле не затирает другое (куски по 1 и 3, с объявлениями и без)', () => {
    const body = 'root = Stack([a, b])\na = Input("e1", "Email", "text", null, $email)\nb = Input("e2", "Repeat", "text", null, $emailConfirm)\n';
    for (const decl of ['$email = ""\n$emailConfirm = ""\n', '']) for (const size of [1, 3]) {
      const prog = decl + body;
      const c = createCore();
      const inputs = () => c.layout(400).nodes.filter((n) => n.primitive === 'Input');
      let a = false, b = false;
      for (let i = 0; i < prog.length; i += size) {
        c.push(prog.slice(i, i + size));
        const [x, y] = inputs();
        const sent = prog.slice(0, i + size);
        if (x && !a && sent.includes('$email)\n')) { c.dispatch({ type: 'input', key: x.key, value: 'me@x.io', caret: 7 }); a = true; }
        else if (y && a && !b && !sent.includes('$emailConfirm)')) { c.dispatch({ type: 'input', key: y.key, value: 'typo@x', caret: 6 }); b = true; }
      }
      c.end();
      const [x, y] = inputs();
      const at = `${JSON.stringify(decl)} по ${size}`;
      expect(b, at).toBe(true);
      expect([x!.props.text, y!.props.text], at).toEqual(['me@x.io', 'typo@x']);
      expect(clean(c.state()), at).toEqual({ $email: 'me@x.io', $emailConfirm: 'typo@x' });
    }
  });
  it('(л) объявленная $em остаётся при привязке $email: ввод до привязки уходит в поле', () => {
    const prog = '$em = "keep"\nroot = Stack([t, s])\nt = TextContent($em)\ns = Input("q", "S", "text", null, $email)\n';
    const at = prog.indexOf('$email)') ;
    const c = createCore();
    c.push(prog.slice(0, at));
    typeIn(c, input(c));
    for (const ch of prog.slice(at)) { c.push(ch); c.layout(400); }
    c.end();
    expect(input(c).props.text).toBe('hello');
    expect(c.state()).toMatchObject({ $em: 'keep', $email: 'hello' });
    expect(texts(c)).toContain('keep');
  });
  it('(и) без ввода через поле перенос не идёт: чужое поле с ключом-обрывком сохраняет значение', () => {
    const prog = 'root = Form("f", Buttons([Button("Go")]), [FormControl("A", Input("d", "A")), FormControl("B", Input("dup", "B"))])\n';
    const at = prog.indexOf('Input("dup"') + 'Input("d'.length;
    const c = createCore();
    c.push(prog.slice(0, at));
    const a = c.layout(400).nodes.find((n) => n.primitive === 'Input')!;
    c.dispatch({ type: 'input', key: a.key, value: 'mine', caret: 4 });
    c.push(prog.slice(at));
    c.end();
    expect(c.layout(400).nodes.find((n) => n.key === a.key)!.props.text).toBe('mine');
  });
  it('перенос на повторный кадр один: state и тексты других читателей обновлены, onChange без ввода прежний', () => {
    const prog = '$q = ""\nroot = Stack([t, s])\nt = TextContent($q)\ns = Input("q", "Search", "text", null, $q)\n';
    const at = prog.indexOf('$q)\n', prog.indexOf('s = Input'));
    const c = createCore();
    c.push(prog.slice(0, at));
    typeIn(c, input(c));
    c.push(prog.slice(at));
    c.end();
    expect(input(c).props.text).toBe('hello');
    expect(c.state()).toMatchObject({ $q: 'hello' });
    expect(texts(c)).toContain('hello');
  });
});

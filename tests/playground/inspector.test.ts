// AC-33: the inspector's Code tab (lines, highlight, stream and patch marks), "What Claude sees" and the small helpers.
import { describe, expect, it } from 'vitest';
import library from '../../spec/openui-library.json';
import type { CoreError } from '../../src/contracts';
import { createCore } from '../../src/index';
import { buildSystemPrompt } from '../../src/modules/llm/prompt';
import { COMPONENT_SPECS } from '../../playground/components';
import { codeLines, diffLines, highlight, parseValue, promptFragment, usedIn, widthAt } from '../../playground/inspector';
import { signatureOf } from '../../playground/shelf';

const err = (statementId?: string): CoreError => ({ code: 'unknown-component', statementId, message: 'x' }) as CoreError;
const BASE = 'root = Stack([a, b])\na = Text("x")\nb = Text("y")\n';

describe('highlight', () => {
  it('keeps the line and tags names, components, $state, strings, literals, props and comments', () => {
    const line = 'header = CardHeader(title: "Q4", $price, 12, true) // note';
    const runs = highlight(line);
    expect(runs.map(([, t]) => t).join('')).toBe(line);
    const kind = (t: string) => runs.find(([, x]) => x === t)?.[0];
    expect([kind('header'), kind('CardHeader'), kind('title'), kind('"Q4"'), kind('$price'), kind('12'), kind('true'), kind('// note'), kind('(')])
      .toEqual(['n', 'k', 'p', 's', 'v', 'u', 'u', 'c', 'x']);
    expect(highlight('# a comment')).toEqual([['c', '# a comment']]);
    expect(highlight('  x == y')[0]).toEqual(['', '  x ']); // a comparison names no statement
  });
});

describe('Code tab lines', () => {
  it('a line diff marks the replaced line deleted where it stood, before the added one', () => {
    expect(diffLines(['a', 'b', 'c'], ['a', 'x', 'c'])).toEqual([
      { text: 'a', cls: '' }, { text: 'b', cls: 'del' }, { text: 'x', cls: 'add' }, { text: 'c', cls: '' }]);
    expect(diffLines(['a'], ['a', 'b']).map((l) => l.cls)).toEqual(['', 'add']);
  });
  it('a stream shows its lines, the last one streamed; nothing yet is no line at all', () => {
    expect(codeLines('', undefined, false, [])).toEqual([]);
    const lines = codeLines('root = Stack([a])\na = Te', undefined, false, []);
    expect(lines.map((l) => l.text).join('\n')).toBe('root = Stack([a])\na = Te');
    expect(lines.map((l) => l.cls.trim())).toEqual(['', 'strm']);
    expect(codeLines('root = Stack([a])\n', undefined, true, []).map((l) => l.cls)).toEqual(['', '']);
  });
  it('errors mark the lines of their statement once the stream ends', () => {
    const lines = codeLines('root = Stack([a, b])\na = Nope()\nb = Text("y")', undefined, true, [err('a'), err()]);
    expect(lines.map((l) => l.cls.trim())).toEqual(['', 'e', '']);
  });
  it('a patch shows the merged program: the replaced line deleted while it streams, the added line streamed', () => {
    const live = codeLines('b = Text("z")', BASE, false, []);
    expect(live.map((l) => [l.text, l.cls.trim()])).toEqual([
      ['root = Stack([a, b])', ''], ['a = Text("x")', ''], ['b = Text("y")', 'del'], ['b = Text("z")', 'add strm']]);
    expect(codeLines('b = Text("z")', BASE, true, []).map((l) => [l.text, l.cls])).toEqual([
      ['root = Stack([a, b])', ''], ['a = Text("x")', ''], ['b = Text("z")', 'add']]);
    expect(codeLines('', BASE, false, []).map((l) => l.cls)).toEqual(['', '', '']); // the base, unmarked, before the first chunk
  });
});

describe('Spec & .riv', () => {
  it('"What Claude sees" quotes the system prompt: the custom signatures and the standard ones in use', () => {
    const gauge = COMPONENT_SPECS.find((s) => s.name === 'Gauge')!;
    const prompt = buildSystemPrompt(createCore({ customComponents: [gauge] }).registerCustomComponents([]));
    const f = promptFragment(prompt, ['Gauge'], usedIn('root = Stack([g])\ng = Gauge(50)'));
    const lines = f.split('\n');
    expect(lines.find((l) => l.startsWith('Gauge('))).toContain(signatureOf(gauge).split(' ')[0]);
    expect(lines.filter((l) => !l.startsWith('//')).map((l) => /^\w+/.exec(l)?.[0])).toEqual(['Gauge', 'Stack']);
    const std = Object.keys(library.components).length;
    expect(f).toContain(`(1 of ${std})`);
    expect(f).toContain(`… ${std - 1} more standard components`);
    expect(promptFragment(buildSystemPrompt(library as never), [], new Set())).toContain('none yet');
  });
  it('lists the components a program calls', () => {
    expect([...usedIn('root = Stack([a])\na = Card([CardHeader("x")])')].sort()).toEqual(['Card', 'CardHeader', 'Stack']);
  });
});

describe('helpers', () => {
  it('a $state field is JSON when it parses, else text', () => {
    expect(parseValue('5')).toBe(5);
    expect(parseValue('[1,2]')).toEqual([1, 2]);
    expect(parseValue('hello')).toBe('hello');
  });
  it('the width follows the pointer between 320 px and min(760 px, 60 % of the window)', () => {
    expect(widthAt(1000, 1400)).toBe(400);
    expect(widthAt(1300, 1400)).toBe(320);
    expect(widthAt(100, 1400)).toBe(760);
    expect(widthAt(100, 1000)).toBe(600);
  });
});

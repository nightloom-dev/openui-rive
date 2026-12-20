import { describe, expect, it } from 'vitest';
import { createCore, contextOfState, parseMessage, serializeMessage, stateOfContext } from '../../src/index.js';

const EX = `]]>openui:content?library=support%401.2.0
root = Card([title, saveBtn])
title = TextContent("Order")
saveBtn = Button("Save", @ToAssistant("Save order", {"orderId": 42}))
]]>openui:context
{"formState":{"note":"rush"},"context":{"orderId":42}}
]]>openui:end`;

const ok = (t: string) => { const r = parseMessage(t); if (!r.ok) throw new Error(r.error); return r.message; };

describe('openui message protocol', () => {
  it('serialize(parse(x)) == x для примера §7.2', () => {
    const m = ok(EX);
    expect(m.attrs).toEqual([['library', 'support@1.2.0']]);
    expect(m.ended).toBe(true);
    expect(m.content.startsWith('root = Card')).toBe(true);
    expect(serializeMessage(m)).toBe(EX);
  });
  it('без context и end', () => {
    const x = ']]>openui:content\nroot = Stack([])';
    expect(serializeMessage(ok(x))).toBe(x);
    expect(ok(x).ended).toBe(false);
  });
  it('последний content выигрывает; context до него игнорируется; content посреди строки', () => {
    const m = ok(']]>openui:content\nA\n]]>openui:context\n{"a":1}\n]]>openui:end\ncut]]>openui:content\nB');
    expect(m.content).toBe('B');
    expect(m.context).toBeUndefined();
    expect(m.ended).toBe(false);
  });
  it('текст без маркеров — content; неизвестный вид срезается; текст после end остаётся у секции', () => {
    expect(ok('root = Stack([])').content).toBe('root = Stack([])');
    expect(ok(']]>openui:content\nA\n]]>openui:weird\nzzz\n]]>openui:end\ntail').content).toBe('A\ntail');
  });
  it('битый context — ошибка, не исключение', () => {
    const r = parseMessage(']]>openui:content\nA\n]]>openui:context\n{oops');
    expect(r.ok).toBe(false);
  });
  it('context из state() восстанавливается в formState', () => {
    const state = { $note: 'rush', $n: 3 };
    const text = serializeMessage({ content: 'root = Stack([])', attrs: [], context: contextOfState(state), ended: true });
    expect(stateOfContext(ok(text).context)).toEqual(state);
    expect(stateOfContext(undefined)).toEqual({});
  });
  it('context из state() восстанавливает значения в новом Core; onChange один раз', () => {
    const prog = '$note = "a"\n$n = 1\nroot = Stack([t, i])\nt = TextContent("v=" + $note + $n)\ni = Input("note", "x", "text", $note)\n';
    const a = createCore();
    a.reset(prog);
    a.restoreState({ $note: 'rush', $n: 3 });
    const text = serializeMessage({ content: prog, attrs: [], context: contextOfState(a.state()), ended: true });
    const m = ok(text);
    const b = createCore();
    b.reset(m.content);
    let n = 0;
    b.onChange(() => n++);
    b.restoreState(stateOfContext(m.context));
    expect(n).toBe(1);
    expect(b.state()).toMatchObject({ $note: 'rush', $n: 3 });
    expect(b.layout(300).nodes.map((x) => x.props.text)).toContain('v=rush3');
  });
  it('ключ до объявления ждёт программу', () => {
    const c = createCore();
    c.push('root = Stack([])\n');
    c.restoreState({ $n: 7 });
    c.push('$n = 1\nroot = TextContent("v=" + $n)\n');
    c.end();
    expect(c.state().$n).toBe(7);
  });
});

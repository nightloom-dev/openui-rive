import { describe, expect, it } from 'vitest';
import { contextOfState, parseMessage, serializeMessage, stateOfContext } from '../../src/index.js';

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
});

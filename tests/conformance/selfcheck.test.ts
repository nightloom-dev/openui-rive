// Самопроверка раннера: обнаружение кейсов и подсчёт отчёта на временной копии каталога (фикстуры не трогаем).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bugOf, buildReport, canWriteReport, discover, idChanges, idTypes, isRed, judge, RED, structureProblems, verdict, type Verdict } from './discover';

let root: string;
const mk = (id: string, ...files: string[]) => {
  fs.mkdirSync(path.join(root, id), { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(root, id, f), '{}');
};
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'conf-'));
  mk('a/001-ok', 'input.oui', 'expected.json');
  mk('a/002-no-input', 'expected.json'); // вход потерян: это кейс, не пропуск
  mk('b/001-l2-only', 'interactions.json', 'expected.json');
  mk('b/002-both', 'input.oui', 'interactions.json', 'expected.json');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('conformance раннер: обнаружение и отчёт', () => {
  it('каталог без входа и без interactions.json — кейс (упадёт в прогоне)', () => {
    expect(discover(root).cases).toContain('a/002-no-input');
  });
  it('каталог только с interactions.json — skipped; с входом L1 — кейс', () => {
    const f = discover(root);
    expect(f.skipped).toEqual(['b/001-l2-only']);
    expect(f.cases).toContain('b/002-both');
    expect(f.l2WithInteractions).toBe(2);
  });
  it('кейс, не попавший в passed (исключение, не запущен), считается failed', () => {
    const r = buildReport(discover(root), new Set(['a/001-ok']), {});
    expect(r.passed).toBe(1);
    expect(r.failed).toEqual(['a/002-no-input', 'b/002-both']);
    expect(r.areas.a).toEqual({ passed: 1, total: 2 });
  });
  it('passed + failed + skipped = число обнаруженных каталогов', () => {
    const f = discover(root);
    const r = buildReport(f, new Set(['a/001-ok', 'b/002-both']), { 'a/002-no-input': 'bug-1' });
    expect(r.passed + r.failed.length + r.skipped.length).toBe(4);
    expect(r.knownFailures).toEqual({ 'a/002-no-input': 'bug-1' });
  });
  it('verdict: четыре исхода и исключение', () => {
    expect(verdict([], undefined)).toBe('pass');
    expect(verdict(['d'], 'bug-1')).toBe('known');
    expect(verdict(new Error('x'), 'bug-1')).toBe('known');
    expect(verdict(['d'], undefined)).toBe('fail');
    expect(verdict(new Error('x'), undefined)).toBe('fail');
    expect(verdict([], 'bug-1')).toBe('fixed');
  });
  it('bugOf: известный сбой берётся и из KNOWN_FAILURES, и из STREAM_KNOWN', () => {
    expect(bugOf('x/1', {}, { 'x/1': 'bug-1' })).toBe('bug-1');
    expect(bugOf('x/1', { 'x/1': 'bug-2' }, {})).toBe('bug-2');
    expect(bugOf('x/1', { 'x/1': 'a' }, { 'x/1': 'b' })).toBe('a');
    expect(bugOf('x/1', {}, {})).toBeUndefined();
    expect(isRed(judge('x/1', () => ['d'], bugOf('x/1', {}, { 'x/1': 'bug-1' }), new Set()).verdict)).toBe(false);
  });
  it('judge: упавший кейс и исключение не попадают в passed, известный сбой не красит', () => {
    const passed = new Set<string>();
    const boom = () => {
      throw new Error('boom');
    };
    expect(judge('x/1', () => [], undefined, passed).verdict).toBe('pass');
    expect(judge('x/2', () => ['d'], undefined, passed).verdict).toBe('fail');
    expect(judge('x/3', boom, undefined, passed).verdict).toBe('fail');
    expect(judge('x/4', boom, 'bug-1', passed).verdict).toBe('known');
    expect(judge('x/5', () => [], 'bug-1', passed).verdict).toBe('fixed');
    expect([...passed]).toEqual(['x/1']);
  });
  it('structureProblems: skipped и неизвестный id в KNOWN_FAILURES — нарушения', () => {
    const f = discover(root);
    expect(structureProblems(f, {})).toHaveLength(1);
    expect(structureProblems({ ...f, skipped: [] }, {})).toEqual([]);
    expect(structureProblems({ ...f, skipped: [] }, { 'a/999-nope': 'bug-1' })).toHaveLength(1);
    expect(structureProblems({ ...f, skipped: [] }, { 'a/001-ok': 'bug-1' })).toEqual([]);
  });
  it('isRed: полная таблица исходов (новый исход без решения роняет тест)', () => {
    const want: Record<Verdict, boolean> = { pass: false, known: false, fail: true, fixed: true };
    expect(RED).toEqual(want);
    for (const [v, red] of Object.entries(want)) expect(isRed(v as Verdict), v).toBe(red);
  });
  it('canWriteReport: пишем только полный прогон своих фикстур при зелёной структуре', () => {
    const ok = { report: '1', fixtures: undefined, problems: [], found: 3, ran: 3 };
    expect(canWriteReport(ok)).toBe(true);
    expect(canWriteReport({ ...ok, report: undefined })).toBe(false);
    expect(canWriteReport({ ...ok, report: '' })).toBe(false);
    expect(canWriteReport({ ...ok, fixtures: '/чужие' })).toBe(false);
    expect(canWriteReport({ ...ok, problems: ['красная структура'] })).toBe(false);
    expect(canWriteReport({ ...ok, ran: 2 })).toBe(false);
    expect(canWriteReport({ ...ok, found: 0, ran: 0 })).toBe(true);
  });
  it('отчёт с падениями пишется честно: failed перечислены', () => {
    const f = discover(root);
    expect(canWriteReport({ report: '1', problems: structureProblems({ ...f, skipped: [] }, {}), found: f.cases.length, ran: f.cases.length })).toBe(true);
    expect(buildReport(f, new Set(['a/001-ok']), {}).failed).toEqual(['a/002-no-input', 'b/002-both']);
  });
  it('idTypes/idChanges: смена typeName и исчезновение выданного id — нарушение, появление нового — нет', () => {
    const el = (componentId: string, typeName: string, props: object = {}) => ({ type: 'element', typeName, componentId, props });
    const t0 = el('root', 'Stack', { children: [el('a', 'Text')] });
    expect([...idTypes(t0)]).toEqual([['root', 'Stack'], ['a', 'Text']]);
    expect(idChanges([t0, el('root', 'Stack', { children: [el('a', 'Text'), el('b', 'Card')] })])).toEqual([]);
    expect(idChanges([t0, el('root', 'Stack')])).toEqual(['префикс 0 -> 1: a был Text, стал исчез']);
    expect(idChanges([t0, t0, el('root', 'Stack', { children: [el('a', 'Card')] })])).toEqual(['префикс 1 -> 2: a был Text, стал Card']);
    expect(idChanges([null, t0])).toEqual([]);
  });
});

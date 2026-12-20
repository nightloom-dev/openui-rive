import { describe, expect, it } from 'vitest';
import { benchBadges, summarize, tally, type Report } from '../../playground/report/summary';
import real from '../conformance/report.json';

const synthetic: Report = {
  areas: { zeta: { passed: 1, total: 2 }, alpha: { passed: 3, total: 3 } },
  failed: ['zeta/002-x'],
  passed: 4,
  total: 5,
};

describe('summarize', () => {
  it('real report: invariants (pass <= total, areas add up to total)', () => {
    const s = summarize(real as Report);
    expect(s.l1.pass).toBeLessThanOrEqual(s.l1.total);
    expect(s.l2!.pass).toBeLessThanOrEqual(s.l2!.total);
    expect(s.l2Groups.reduce((n, g) => n + g.total, 0)).toBe(real.l2.total);
    expect(s.l1).toMatchObject({ pass: real.passed, total: real.total });
    expect(s.groups.reduce((n, g) => n + g.total, 0)).toBe(real.total);
  });

  it('no l2 key: L2 is null and shown as a dash', () => {
    const s = summarize(synthetic);
    expect(s.l2).toBeNull();
    expect(tally('L2', s.l2)).toBe('L2 —');
  });

  it('l2 key: its own pass/total', () => {
    const s = summarize({ ...synthetic, l2: { areas: {}, failed: [], passed: 11, total: 12 } });
    expect(s.l2).toMatchObject({ pass: 11, total: 12 });
    expect(tally('L2', s.l2)).toBe('L2 11/12');
    expect(s.l1).toMatchObject({ pass: 4, total: 5 });
  });

  it('l2 failures, known failures and skipped cases are listed with their level; a known failure is not a pass', () => {
    // the runner puts a known failure in `failed` and in `knownFailures`
    const s = summarize({
      ...synthetic, failed: ['zeta/002-x', 'zeta/003-y'], knownFailures: { 'zeta/003-y': 'bug-1' }, skipped: ['zeta/004-z'],
      l2: { areas: { actions: { passed: 1, total: 2 } }, failed: ['actions/002-q'], knownFailures: { 'actions/002-q': 'bug-2' }, passed: 1, total: 2 },
    });
    expect(s.failed).toEqual(['L1 zeta/002-x', 'L1 zeta/003-y (known: bug-1)', 'L2 actions/002-q (known: bug-2)']);
    expect(s.notes).toEqual(['L1 skipped zeta/004-z']);
    expect([s.l1.pass, s.l2!.pass]).toEqual([4, 1]); // a known failure is not a pass
    expect([s.l1.clean, s.l2!.clean]).toEqual([false, false]);
    expect(s.l2Groups).toEqual([{ name: 'actions', pass: 1, total: 2 }]);
  });

  it('clean: all passed and no failed, known or skipped', () => {
    const all = { areas: {}, failed: [], passed: 2, total: 2 };
    expect(summarize(all).l1.clean).toBe(true);
    expect(summarize({ ...all, skipped: ['a/1'] }).l1.clean).toBe(false);
    expect(summarize({ ...all, knownFailures: { 'a/1': 'b' } }).l1.clean).toBe(false);
    expect(summarize({ ...all, passed: 1 }).l1.clean).toBe(false);
  });

  it('one failure: failed holds the fixture id, groups sorted by name with their own counts', () => {
    const s = summarize(synthetic);
    expect(s.failed).toEqual(['L1 zeta/002-x']);
    expect(s.groups).toEqual([{ name: 'alpha', pass: 3, total: 3 }, { name: 'zeta', pass: 1, total: 2 }]);
    expect(tally('L1', s.l1)).toBe('L1 4/5');
  });
});

describe('benchBadges', () => {
  it('no report: no badges; measured numbers only', () => {
    expect(benchBadges(undefined)).toEqual([]);
    expect(benchBadges({ fps: 59.6 })).toEqual([{ testid: 'badge-fps', text: '60 FPS', ok: true }]);
    expect(benchBadges({ fps: 30, remounts: 2 }).map((b) => [b.text, b.ok])).toEqual([['30 FPS', false], ['2 remounts', false]]);
  });
});

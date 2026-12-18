// Query invokes its tool exactly once per change to a state dependency.
// Conformance runner deduplicates consecutive identical calls, so count raw calls directly.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';
import type { LibrarySpec } from '../../src/modules/core/runtime';

const library = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../conformance/fixtures/1.0/library.json'), 'utf8')) as LibrarySpec;
const PROGRAM = [
  '$status = "open"',
  '$x = "a"',
  'root = Stack([filter, other, Metric("Tickets", @Count(tickets.rows))])',
  'filter = Input("status", "Status", $status)',
  'other = Input("x", "X", $x)',
  'tickets = Query("listTickets", {status: $status}, {rows: []})',
  '',
].join('\n');

const settle = () => new Promise<void>((r) => setImmediate(r));

function setup() {
  const calls: unknown[] = [];
  const core = createCore({ library, ghosts: false, tools: { listTickets: async (args) => (calls.push(args), { rows: [] }) } });
  core.reset(PROGRAM);
  const frame = async () => { core.layout(360); await settle(); core.layout(360); await settle(); };
  const type = async (key: string, value: string) => { core.dispatch({ type: 'input', key, value, caret: value.length }); await frame(); };
  return { calls, frame, type };
}

describe('Query: single tool call per state change', () => {
  it('initial render makes 1 call; repeated unchanged layouts make 0 additional calls', async () => {
    const { calls, frame } = setup();
    await frame();
    expect(calls).toEqual([{ status: 'open' }]);
    await frame();
    await frame();
    expect(calls).toHaveLength(1);
  });
  it('updating unrelated $x triggers 0 calls; updating query arg triggers exactly 1 call', async () => {
    const { calls, frame, type } = setup();
    await frame();
    await type('other', 'b');
    expect(calls).toHaveLength(1);
    await type('filter', 'closed');
    expect(calls).toEqual([{ status: 'open' }, { status: 'closed' }]);
    await frame();
    expect(calls).toHaveLength(2);
  });
});

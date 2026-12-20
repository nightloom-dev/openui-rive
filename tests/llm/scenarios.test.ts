import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../../src/index';
import { jsonlText, main } from '../../src/modules/llm/record';
import { COMPONENT_SPECS } from '../../playground/components';
import { COMPONENT_SCENARIOS } from '../../playground/record-components';
import { SCENARIOS, systemPrompt, userPrompt } from '../../src/modules/llm/scenarios';
import type { LlmProvider } from '../../src/modules/llm/provider';

afterEach(() => vi.restoreAllMocks());

const seen: { system?: string; prompt: string }[] = [];
const mock: LlmProvider = { async *stream(o) { seen.push(o); yield 'root = Stack([a])\n'; yield 'a = TextContent("hi")\n'; } };
const tmp = () => mkdtempSync(join(tmpdir(), 'scn-'));

describe('scenarios', () => {
  it('there are 8 uniquely named scenarios; patch bases exist', () => {
    expect(SCENARIOS).toHaveLength(8);
    const names = SCENARIOS.map((s) => s.name);
    expect(new Set(names).size).toBe(8);
    for (const s of SCENARIOS) if (s.basedOn) expect(names.indexOf(s.basedOn)).toBeLessThan(names.indexOf(s.name));
  });

  it('system prompt comes from generateSystemPrompt and lists library components', () => {
    const p = systemPrompt();
    expect(p).toContain('Card(');
    expect(p).toContain('OpenUI Lang only');
  });

  it('every prompt builds; the patch prompt embeds the base program and refuses without it', () => {
    for (const s of SCENARIOS) {
      const text = userPrompt(s, s.basedOn ? 'root = Stack([])' : undefined);
      expect(text).toContain(s.prompt);
      if (s.basedOn) expect(text).toContain('root = Stack([])');
    }
    expect(() => userPrompt(SCENARIOS[1]!)).toThrow(/q4-revenue/);
  });

  it('--all writes 8 files, the patch one built from the first recording', async () => {
    const dir = tmp();
    seen.length = 0;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(await main(['--all', '--dir', dir], {}, mock)).toBe(0);
      expect(readdirSync(dir).sort()).toEqual(SCENARIOS.map((s) => `${s.name}.jsonl`).sort());
      expect(seen).toHaveLength(8);
      expect(seen.every((o) => o.system === systemPrompt())).toBe(true);
      expect(seen[1]!.prompt).toContain('a = TextContent("hi")');
    } finally { rmSync(dir, { recursive: true }); }
  });

  it('--scenario of a patch without its base: error, nothing written', async () => {
    const dir = tmp();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await main(['--scenario', 'q4-revenue-weekly', '--dir', dir], {}, mock)).toBe(1);
      expect(String(err.mock.calls[0]?.[0])).toContain('record q4-revenue first');
      expect(readdirSync(dir)).toEqual([]);
    } finally { rmSync(dir, { recursive: true }); }
  });

  it('--all without a key: error, nothing written; unknown scenario is a usage error', async () => {
    const dir = tmp();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await main(['--all', '--dir', dir], {}, undefined, () => undefined)).toBe(1);
      expect(String(err.mock.calls[0]?.[0])).toContain('ANTHROPIC_API_KEY');
      expect(readdirSync(dir)).toEqual([]);
      expect(await main(['--scenario', 'nope'], {}, mock)).toBe(2);
    } finally { rmSync(dir, { recursive: true }); }
  });
});

/** Feeds one recorded scenario file to a fresh Core; returns its errors. */
function coreErrors(dir: string, f: string) {
  const s = SCENARIOS.find((x) => `${x.name}.jsonl` === f);
  if (!s && f !== 'probe.jsonl' && !COMPONENT_SCENARIOS.some((x) => `${x.name}.jsonl` === f)) throw new Error(`${f} is not a known scenario`);
  const chunksOf = (n: string) => readFileSync(join(dir, n), 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk);
  const core = createCore({ customComponents: COMPONENT_SPECS });
  if (s?.basedOn) {
    core.reset(jsonlText(readFileSync(join(dir, `${s.basedOn}.jsonl`), 'utf8')));
    chunksOf(f).forEach((c) => core.applyPatch(c, false));
    core.applyPatch('', true);
  } else {
    chunksOf(f).forEach((c) => core.push(c));
    core.end();
  }
  return core.errors();
}

describe('recorded streams', () => {
  it('the checker accepts a good stream and catches a broken one', async () => {
    const dir = tmp();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await main(['--all', '--dir', dir], {}, mock);
      expect(coreErrors(dir, 'signup.jsonl')).toEqual([]);
      expect(coreErrors(dir, 'q4-revenue-weekly.jsonl')).toEqual([]);
      writeFileSync(join(dir, 'table.jsonl'), '{"t":0,"chunk":"root = Nope()\\n"}\n');
      expect(coreErrors(dir, 'table.jsonl')).not.toEqual([]);
    } finally { rmSync(dir, { recursive: true }); }
  });

  // Every file in playground/streams: the 8 recorded scenarios (patches via applyPatch on their base) and probe.jsonl (a plain program).
  it('every recorded stream in playground/streams parses in Core without errors', () => {
    const dir = 'playground/streams';
    const files = readdirSync(dir).filter((x) => x.endsWith('.jsonl'));
    expect(files.sort()).toEqual([...SCENARIOS.map((s) => `${s.name}.jsonl`), ...COMPONENT_SCENARIOS.map((s) => `${s.name}.jsonl`), 'probe.jsonl'].sort());
    for (const f of files) {
      expect(coreErrors(dir, f), f).toEqual([]);
    }
  });
});

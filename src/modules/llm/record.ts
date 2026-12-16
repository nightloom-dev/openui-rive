// Records a model stream to playground/streams/<name>.jsonl as {t, chunk} lines (SPEC 7.2).
// Usage: npm run record -- --probe [--model <id>] [--out <file>]
//        npm run record -- --all | --scenario <name> [--model <id>] [--dir <dir>]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { anthropicProvider, DEFAULT_MODEL, type LlmProvider } from './provider.ts';
import { SCENARIOS, systemPrompt, userPrompt } from './scenarios.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

// The probe sends the same system prompt as the scenarios (scenarios.ts) with a short OpenUI Lang request.
export const PROBE_PROMPT = 'A short Q4 revenue summary: a heading, two KPI cards (total revenue, growth) with labels, and one sentence of commentary.';

/** Key from the environment, else from `.env` text (`KEY=v`, `export KEY=v`, quotes and trailing `# comment` allowed). Never logged. */
export function readApiKey(env: Record<string, string | undefined>, dotenv?: string): string | undefined {
  if (env.ANTHROPIC_API_KEY) return env.ANTHROPIC_API_KEY;
  const v = dotenv?.match(/^[ \t]*(?:export[ \t]+)?ANTHROPIC_API_KEY[ \t]*=[ \t]*(.*)$/m)?.[1]?.trim();
  if (!v) return undefined;
  const q = v.match(/^(['"])(.*?)\1/);
  return (q ? q[2] : v.replace(/\s+#.*$/, '').trim()) || undefined;
}

/** Collects chunks with `t` = ms since the first call of `now`. Returns the jsonl text. */
export async function record(chunks: AsyncIterable<string>, now: () => number = Date.now): Promise<string> {
  const t0 = now();
  const lines: string[] = [];
  for await (const chunk of chunks) lines.push(JSON.stringify({ t: now() - t0, chunk }));
  return lines.length ? lines.join('\n') + '\n' : '';
}

function defaultDotenv(): string | undefined {
  try { return readFileSync(resolve(ROOT, '.env'), 'utf8'); } catch { return undefined; }
}

/** Replays {t, chunk} jsonl back into the concatenated text. */
export function jsonlText(jsonl: string): string {
  return jsonl.trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk).join('');
}

export async function main(argv: string[], env: Record<string, string | undefined>, provider?: LlmProvider, readDotenv: () => string | undefined = defaultDotenv): Promise<number> {
  const flag = (n: string) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
  const probe = argv.includes('--probe');
  const wanted = argv.includes('--all') ? SCENARIOS : SCENARIOS.filter((s) => s.name === flag('--scenario'));
  if (!probe && !wanted.length) {
    console.error(`record: pass --probe, --all or --scenario <${SCENARIOS.map((s) => s.name).join('|')}>`);
    return 2;
  }
  if (!provider) {
    const key = readApiKey(env, readDotenv());
    if (!key) {
      console.error('record: ANTHROPIC_API_KEY is not set (environment or the repo-root .env); cannot call the provider.');
      return 1;
    }
    provider = anthropicProvider(key);
  }
  const model = flag('--model') ?? env.LLM_MODEL ?? DEFAULT_MODEL;
  const system = systemPrompt();
  if (!probe) {
    const dir = flag('--dir') ?? resolve(ROOT, 'playground/streams');
    for (const s of wanted) {
      let base: string | undefined;
      if (s.basedOn) {
        const f = resolve(dir, `${s.basedOn}.jsonl`);
        if (!existsSync(f)) { console.error(`record: ${s.name} needs ${f}; record ${s.basedOn} first`); return 1; }
        base = jsonlText(readFileSync(f, 'utf8'));
      }
      const code = await recordTo(provider, { model, system, prompt: userPrompt(s, base) }, resolve(dir, `${s.name}.jsonl`));
      if (code) return code;
    }
    return 0;
  }
  return recordTo(provider, { model, system, prompt: PROBE_PROMPT }, flag('--out') ?? 'playground/streams/probe.jsonl');
}

async function recordTo(provider: LlmProvider, req: { model: string; system?: string; prompt: string }, out: string): Promise<number> {
  let jsonl: string;
  try {
    jsonl = await record(provider.stream({ ...req, ...(req.system ? { maxTokens: 16000 } : {}) }));
    if (!jsonl) throw new Error('empty stream');
  } catch (e) {
    console.error(`record: request failed: ${e instanceof Error ? e.constructor.name + ': ' + e.message.slice(0, 200) : 'unknown error'}`);
    return 1;
  }
  try {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, jsonl);
  } catch (e) {
    console.error(`record: cannot write ${out}: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown error'}`);
    return 1;
  }
  console.log(`record: wrote ${out} (model ${req.model})`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2), process.env);

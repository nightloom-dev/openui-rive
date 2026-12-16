// Records a model stream to playground/streams/<name>.jsonl as {t, chunk} lines (SPEC 7.2).
// Usage: npm run record -- --probe [--model <id>] [--out <file>]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { anthropicProvider, DEFAULT_MODEL, type LlmProvider } from './provider.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

// The system prompt from generateSystemPrompt gets wired in when it exists (SPEC 7.1). Until then probe.jsonl
// stays a hand-written mock and the task stays mock-only.
export const PROBE_PROMPT = 'Write a short Q4 revenue summary: a heading, two numbers with labels, and one sentence of commentary.';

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

export async function main(argv: string[], env: Record<string, string | undefined>, provider?: LlmProvider, readDotenv: () => string | undefined = defaultDotenv): Promise<number> {
  const flag = (n: string) => argv[argv.indexOf(n) + 1];
  if (!argv.includes('--probe')) {
    console.error('record: only --probe is supported so far');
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
  const model = (argv.includes('--model') ? flag('--model') : undefined) ?? env.LLM_MODEL ?? DEFAULT_MODEL;
  const out = (argv.includes('--out') ? flag('--out') : undefined) ?? 'playground/streams/probe.jsonl';
  let jsonl: string;
  try {
    jsonl = await record(provider.stream({ model, prompt: PROBE_PROMPT }));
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
  console.log(`record: wrote ${out} (model ${model})`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2), process.env);

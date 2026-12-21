// Records the replays of the demo .riv components (UPGRADE_PLAN 4.3.4) to playground/streams/<name>.jsonl.
// The system prompt is built from the library spec extended by Core.registerCustomComponents (ADR-0013).
// Usage: npm run record:components [-- --scenario <name>] [--model <id>] [--dir <dir>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CustomComponentSpec } from '../src/contracts';
import { createServer } from 'vite';
import { buildSystemPrompt } from '../src/modules/llm/prompt.ts';
import { anthropicProvider, DEFAULT_MODEL, type LlmProvider } from '../src/modules/llm/provider.ts';
import { readApiKey, record } from '../src/modules/llm/record.ts';
import { COMPONENT_NAMES } from './components-list.ts';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');

export const COMPONENT_SCENARIOS = [
  { name: 'gauge-forecast', prompt: 'A revenue forecast with a Gauge. One Card in two floors. Top, a wrapping row of three equal columns: a Gauge for the growth assumption (label "Growth", unit "%", bound to a $growth variable that starts at 40), then two compact KPIs, each a small caption over a large value: "Forecast revenue", "$" + 1200 * (1 + $growth / 100) rounded + "k", and "December run-rate", "$" + 100 * (1 + $growth / 100) rounded + "k / mo". Below, full width: a line chart of the monthly forecast. No @ToAssistant.' },
  { name: 'rating-feedback', prompt: 'A feedback card: a Rating bound to a $score variable (starts at 0, label "Rating"), a large TextContent reacting to $score ("Tap a star to rate" at 0, else "<score> / 5 · " and a word per score, e.g. "Great!" for 4), and a compact Buttons row with a primary "Send feedback" that sends the score to the assistant with @ToAssistant.' },
  { name: 'status-mascot', prompt: 'An "Agent Status" card: a StatusMascot whose mood is a $mood variable (starts at "idle"), a small TextContent with the mood, and a Buttons row Idle, Happy, Thinking, Alert that set $mood with @Set; the button of the current mood is primary. No @ToAssistant.' },
];

export const componentSpecs = (): CustomComponentSpec[] =>
  COMPONENT_NAMES.map((n) => JSON.parse(readFileSync(resolve(ROOT, `kits/components/${n}.openui.json`), 'utf8')) as CustomComponentSpec);

/** System prompt with the components listed: Core's own `registerCustomComponents` (the call the host uses). */
export const componentSystemPrompt = (createCore: typeof import('../src/index').createCore): string =>
  buildSystemPrompt(createCore().registerCustomComponents(componentSpecs()));

// Core is not runnable by Node's type stripping (extensionless imports): load it through Vite, as the dev server does.
async function loadSystemPrompt(): Promise<string> {
  const vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try { return componentSystemPrompt((await vite.ssrLoadModule('/src/index.ts')).createCore); } finally { await vite.close(); }
}

export async function main(argv: string[], env: Record<string, string | undefined>, provider?: LlmProvider, system?: string): Promise<number> {
  const flag = (n: string) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
  const wanted = COMPONENT_SCENARIOS.filter((s) => !flag('--scenario') || s.name === flag('--scenario'));
  if (!wanted.length) { console.error('record-components: unknown scenario'); return 2; }
  if (!provider) {
    let dotenv: string | undefined;
    try { dotenv = readFileSync(resolve(ROOT, '.env'), 'utf8'); } catch { /* env only */ }
    const key = readApiKey(env, dotenv);
    if (!key) { console.error('record-components: ANTHROPIC_API_KEY is not set (environment or the repo-root .env).'); return 1; }
    provider = anthropicProvider(key);
  }
  const dir = flag('--dir') ?? resolve(ROOT, 'playground/streams');
  const model = flag('--model') ?? env.LLM_MODEL ?? DEFAULT_MODEL;
  system ??= await loadSystemPrompt();
  mkdirSync(dir, { recursive: true });
  for (const s of wanted) {
    const jsonl = await record(provider.stream({ model, system, prompt: s.prompt, maxTokens: 16000 }));
    if (!jsonl) { console.error(`record-components: ${s.name}: empty stream`); return 1; }
    writeFileSync(resolve(dir, `${s.name}.jsonl`), jsonl);
    console.log(`record-components: wrote ${s.name}.jsonl (model ${model})`);
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2), process.env);

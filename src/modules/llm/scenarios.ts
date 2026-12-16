// The 8 replay scenarios (SPEC 7.2) and the static system prompt (SPEC 7.1).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateSystemPrompt, type LibrarySpec } from '@openuidev/lang-core';
import { SCENARIOS, type Scenario } from './scenario-list.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

export { SCENARIOS, type Scenario };

const PREAMBLE = 'You build compact, readable interfaces. Reply with OpenUI Lang only: no prose, no code fences.';

/** Static system prompt built from the committed library spec; same for every scenario. */
export function systemPrompt(): string {
  const library = JSON.parse(readFileSync(resolve(ROOT, 'spec/openui-library.json'), 'utf8')) as LibrarySpec;
  return generateSystemPrompt({ library, promptOptions: { preamble: PREAMBLE, bindings: true, editMode: true } });
}

/** User message for a scenario; `base` is the program a patch scenario edits. */
export function userPrompt(s: Scenario, base?: string): string {
  if (!s.basedOn) return s.prompt;
  if (!base) throw new Error(`scenario ${s.name} needs the recorded program of ${s.basedOn}`);
  return `Current program:\n\n${base}\n\nRequest: ${s.prompt}\n\nReply with only the changed statements.`;
}

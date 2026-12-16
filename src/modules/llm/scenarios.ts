// The 8 replay scenarios (SPEC 7.2) and the static system prompt (SPEC 7.1).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateSystemPrompt, type LibrarySpec } from '@openuidev/lang-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

export interface Scenario {
  name: string;
  /** User request. */
  prompt: string;
  /** Patch scenario: the request is sent together with the program recorded for this scenario (SPEC 5.6). */
  basedOn?: string;
}

export const SCENARIOS: Scenario[] = [
  { name: 'q4-revenue', prompt: 'Q4 revenue breakdown with a forecast and a scenario calculator. Include KPI cards (total revenue, growth, margin), a monthly revenue chart, a regional table, and a calculator: sliders for price change and customer growth, a Select for the scenario, and a result computed with $variables and @-functions.' },
  { name: 'q4-revenue-weekly', basedOn: 'q4-revenue', prompt: 'Change the monthly revenue chart to show revenue by week. Keep everything else as it is.' },
  { name: 'signup', prompt: 'A registration form: name, email, password, a country Select, a terms-accepted switch (SwitchItem), and a Sign up button that sends the form to the assistant.' },
  { name: 'support-dashboard', prompt: 'A customer support dashboard: KPI cards (open tickets, average first response, CSAT), tickets by priority as a chart, and a table of the 8 newest tickets with status Tags.' },
  { name: 'trip-plan', prompt: 'A 3-day trip plan for Lisbon: a header with dates, one Card per day with a Steps list of activities and times, a budget breakdown, and a packing checklist.' },
  { name: 'settings', prompt: 'A settings screen with Tabs (Profile, Notifications, Privacy): Inputs for the profile, switches (SwitchGroup) for notifications, a theme Select, a volume Slider, and Save and Cancel buttons.' },
  { name: 'table', prompt: 'A table of 15 employees (name, department, role, salary, start date) with a header, a short summary line above it and a Tag for the department.' },
  { name: 'charts-heavy', prompt: 'A product analytics page with six charts: line (daily active users), bar (revenue by plan), pie (traffic sources), radar (feature usage), area (signups) and scatter (session length vs. purchases), each in its own Card with a CardHeader.' },
];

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

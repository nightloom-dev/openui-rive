// Shareable state (UPGRADE_PLAN 4.6.1): scenario, kit and `$state` in the URL hash; `$state` is an openui:context body.
import { contextOfState, stateOfContext } from '../src/index';

export interface Share { scenario?: string; kit?: string; state: Record<string, unknown> }

export const shareHash = (s: { scenario: string; kit: string; state: Record<string, unknown> }) =>
  `#${new URLSearchParams({ scenario: s.scenario, kit: s.kit, context: JSON.stringify(contextOfState(s.state)) })}`;

/** A hash made by `shareHash`; anything else (empty, foreign, broken JSON) gives an empty share. */
export function parseShare(hash: string): Share {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  let state: Record<string, unknown> = {};
  try { state = stateOfContext(JSON.parse(q.get('context') ?? 'null')); } catch { /* a hand-edited link: no values */ }
  return { scenario: q.get('scenario') ?? undefined, kit: q.get('kit') ?? undefined, state };
}

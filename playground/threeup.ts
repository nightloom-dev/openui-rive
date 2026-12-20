// 3-up (UPGRADE_PLAN 4.6.3): several Cores of one program, one stream and one $state. `tee` feeds the stream to all of
// them, `syncState` carries an input made in one (typing, a slider, a patch) to the others by restoreState (ADR-0017).
import type { Core } from '../src/contracts';

export type Sink = Pick<Core, 'push' | 'end' | 'reset' | 'applyPatch'>;

export const tee = (cores: Sink[]): Sink => ({
  push: (t) => cores.forEach((c) => c.push(t)),
  end: () => cores.forEach((c) => c.end()),
  reset: (b) => cores.forEach((c) => c.reset(b)),
  applyPatch: (t, last) => cores.forEach((c) => c.applyPatch(t, last)),
});

/** When one Core's `$state` changes, the others take it. Returns the unsubscribe. */
export function syncState(cores: Core[]): () => void {
  let busy = false; // restoreState fires the receivers' onChange: that echo is not an input
  let last = JSON.stringify(cores[0]?.state());
  const offs = cores.map((c) => c.onChange(() => {
    if (busy) return;
    const now = JSON.stringify(c.state());
    if (now === last) return;
    last = now;
    busy = true;
    try { for (const o of cores) if (o !== c) o.restoreState(c.state()); } finally { busy = false; }
  }));
  return () => offs.forEach((off) => off());
}

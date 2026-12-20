// 3-up comparison: drives multiple Core instances from one stream and one shared $state. `tee` fans chunks out to all
// instances, and `syncState` mirrors user edits (typing, sliders, patches) across peers via `restoreState`.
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

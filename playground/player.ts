// Replay player: pushes chunks into Core on a timer scaled by speed.
import type { Sink } from './threeup';
import { createPacer } from '../src/modules/web';
import type { Replay } from './replays';

export const SPEEDS = [0.5, 1, 2, 4] as const;
const TAIL_MS = 100; // pause between the last chunk and end()

export const replayDuration = (r: Replay, speed: number) =>
  ((r.chunks.at(-1)?.at ?? 0) + TAIL_MS) / speed;

const BURST = 6; // chunks held back and delivered together by «Jittery network»

/** «Jittery network»: each run of BURST chunks arrives at once, when its last chunk was due: bursts with pauses between. */
export const jittered = (chunks: Replay['chunks']): Replay['chunks'] =>
  chunks.map((c, i) => ({ ...c, at: chunks[Math.min(i - (i % BURST) + BURST - 1, chunks.length - 1)]!.at }));

/** `pacing`: chunks go through the host's pacing buffer (ends after the last one); off, they go straight in. */
export function createPlayer(onChunk: (text: string) => void, onEnd: () => void, { pacing = false } = {}) {
  let timers: ReturnType<typeof setTimeout>[] = [];
  let pacer: ReturnType<typeof createPacer> | undefined;
  const stop = () => { timers.forEach(clearTimeout); timers = []; pacer?.clear(); };
  return {
    stop,
    /** `core` must already be fresh, or hold the run's first `from` chunks (a seek on the tape: the run goes on from
     * there, on the replay's own clock); starts a new run and cancels the previous one. */
    play(core: Sink, r: Replay, speed: number, jitter = false, from = 0) {
      stop();
      if (r.base !== undefined && !from) core.reset(r.base);
      const patch = r.base !== undefined;
      const deliver = (text: string) => { if (patch) core.applyPatch(text, false); else core.push(text); onChunk(text); };
      pacer = pacing ? createPacer(deliver) : undefined;
      const t0 = from ? r.chunks[from - 1]!.at : 0;
      for (const c of (jitter ? jittered(r.chunks) : r.chunks).slice(from)) {
        timers.push(setTimeout(() => (pacer ? pacer.write(c.text) : deliver(c.text)), (c.at - t0) / speed));
      }
      const finish = () => { if (patch) core.applyPatch('', true); else core.end(); onEnd(); };
      timers.push(setTimeout(() => (pacer ? pacer.drain(finish) : finish()), replayDuration(r, speed) - t0 / speed));
    },
  };
}

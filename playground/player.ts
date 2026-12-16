// Replay player: pushes chunks into Core on a timer scaled by speed.
import type { Core } from '../src/contracts';
import type { Replay } from './replays';

export const SPEEDS = [0.5, 1, 2, 4] as const;
const TAIL_MS = 100; // pause between the last chunk and end()

export const replayDuration = (r: Replay, speed: number) =>
  ((r.chunks.at(-1)?.at ?? 0) + TAIL_MS) / speed;

export function createPlayer(onChunk: (text: string) => void, onEnd: () => void) {
  let timers: ReturnType<typeof setTimeout>[] = [];
  const stop = () => { timers.forEach(clearTimeout); timers = []; };
  return {
    stop,
    /** `core` must already be fresh; starts a new run and cancels the previous one. */
    play(core: Core, r: Replay, speed: number) {
      stop();
      for (const c of r.chunks) {
        timers.push(setTimeout(() => { core.push(c.text); onChunk(c.text); }, c.at / speed));
      }
      timers.push(setTimeout(() => { core.end(); onEnd(); }, replayDuration(r, speed)));
    },
  };
}

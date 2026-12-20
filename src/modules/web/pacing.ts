// Intentional pacing (language.md §4, UPGRADE_PLAN §4.2.3): spreads bursty network chunks over time so the scene grows
// at an even pace. Chunks keep their order and content; each leaves at most `maxDelayMs` after it arrived. Off by default
// (Core, L1/L2 and the fuzzer feed chunks straight in): the host app wraps its `push` with `createPacer` to turn it on.

export interface Pacer {
  /** Queue a chunk. */
  write(chunk: string): void;
  /** Release everything queued now, in order (the end of the stream: no chunk may be left behind it). */
  flush(): void;
  /** Drop what is queued (a run was cancelled). */
  clear(): void;
}

/** Longest a chunk may wait, ms (UPGRADE_PLAN §4.2.3). */
export const PACING_MAX_DELAY_MS = 200;
const TICK_MS = 16; // about one frame: one chunk leaves per tick

export function createPacer(emit: (chunk: string) => void, maxDelayMs = PACING_MAX_DELAY_MS): Pacer {
  const queue: { at: number; chunk: string }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = () => {
    timer = undefined;
    const now = Date.now();
    // One chunk per tick; those that would pass the ceiling by the next tick go now.
    do emit(queue.shift()!.chunk); while (queue.length && now + TICK_MS - queue[0]!.at > maxDelayMs);
    if (queue.length) timer = setTimeout(tick, TICK_MS);
  };
  const clear = () => { clearTimeout(timer); timer = undefined; queue.length = 0; };
  return {
    write(chunk) {
      queue.push({ at: Date.now(), chunk });
      timer ??= setTimeout(tick, TICK_MS);
    },
    flush() {
      const rest = queue.splice(0);
      clear();
      for (const q of rest) emit(q.chunk);
    },
    clear,
  };
}

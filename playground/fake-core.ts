// Fake Core (PHASE0 §4): implements the Core contract over pre-made JSON scenes.
// Each push() advances to the next frame; end() jumps to the last one. No parsing, no layout.
import type { Core, CoreError, Scene, HostEvent } from '../src/contracts';

export interface FakeCoreOptions {
  /** `false` = strict mode (R-6): ghost nodes are dropped from the scene. */
  ghosts?: boolean;
  /** Reported by errors() only after end(). */
  errors?: CoreError[];
}

const isGhost = (key: string, primitive: string) => primitive === 'Ghost' || key.endsWith('/~ghost');

export function createFakeCore(frames: Scene[], opts: FakeCoreOptions = {}): Core {
  const ghosts = opts.ghosts ?? true;
  const changeCbs = new Set<() => void>();
  const actionCbs = new Set<(a: { action: string; args: unknown[] }) => void>();
  let pushed = 0;
  let ended = false;
  let focused: string | null = null;
  let state: Record<string, unknown> = {};
  const changed = () => changeCbs.forEach((cb) => cb());
  const empty = (): Scene => ({ width: 0, height: 0, nodes: [] });
  const frame = (): Scene =>
    pushed === 0 ? empty() : structuredClone(frames[Math.min(pushed, frames.length) - 1] ?? empty());

  return {
    push() { pushed++; changed(); },
    end() { ended = true; pushed = frames.length; changed(); },
    reset() { pushed = 0; ended = false; focused = null; state = {}; changed(); },
    applyPatch(_chunk, done) { if (done) ended = true; changed(); },
    setKit() {}, // fake Core has no layout, so the kit is irrelevant
    layout() {
      const s = frame();
      return ghosts ? s : { ...s, nodes: s.nodes.filter((n) => !isGhost(n.key, n.primitive)) };
    },
    dispatch(e: HostEvent) {
      if (e.type === 'focus') focused = e.key;
      else if (e.type === 'blur') focused = focused === e.key ? null : focused;
      else if (e.type === 'click') {
        const hit = frame().nodes.find((n) => n.key === e.key);
        if (hit?.role === 'button') actionCbs.forEach((cb) => cb({ action: 'ToAssistant', args: [e.key] }));
      }
      else if (e.type === 'input' || e.type === 'change') state = { ...state, [e.key]: e.value };
      changed();
    },
    onChange(cb) { changeCbs.add(cb); return () => changeCbs.delete(cb); },
    onHostAction(cb) { actionCbs.add(cb); return () => actionCbs.delete(cb); },
    focusedKey: () => focused,
    errors: () => (ended ? [...(opts.errors ?? [])] : []),
    state: () => ({ ...state }),
  };
}

// Shared stream stability checker for character/chunked streams (ghosts.test.ts, gallery.test.ts). Not a test file.
import { sceneProblems, type Core, type CustomComponentSpec, type LibrarySpec, type Scene } from '../../src/contracts/index';
import { createCore } from '../../src/index';

export const cut = (s: string, n: number) => Array.from({ length: Math.ceil(s.length / n) }, (_, i) => s.slice(i * n, (i + 1) * n));
export const hasPrefix = (s: Scene, x: string) => s.nodes.some((n) => n.key.replace(/#\d+$/, '') === x || n.key.startsWith(`${x}/`) || n.key.startsWith(`${x}.`));

/**
 * Strict streaming rule: `x/~ghost` disappears only if in the same frame (a) nodes for x exist (`x`, `x/`, `x.`), (b) nodes or ghosts
 * of x's children (references from statement x) appeared, or (c) x's value is not a component call. The value is read from the full program.
 */
/** Inline-flow wrap continuation: key `<segment key>.<n>` (n >= 1) with a Text node at `<segment key>`; this is layout wrapping, not a distinct logical node. */
export const isFlowPart = (scene: Scene, k: string) => {
  const part = /^(.+)\.[1-9]\d*$/.exec(k)?.[1];
  return !!part && scene.nodes.some((x) => x.key === part && x.primitive === 'Text');
};

export function allowed(scene: Scene, x: string, program: string) {
  if (hasPrefix(scene, x)) return true;
  const m = new RegExp(`(?:^|\\n)${x} = (.*)`).exec(program);
  if (!m) return false;
  if (!/^[A-Z]\w*\(/.test(m[1]!)) return true;
  // descendants of x via statements (x = Stack([y]), y = Stack([z, w])): grandchild nodes and ghosts, including undefined ones, also count as content of x
  const kids = new Set<string>(), todo = [m[1]!];
  while (todo.length) for (const r of todo.pop()!.replace(/"(?:[^"\\]|\\.)*"/g, '').matchAll(/\b([a-z]\w*)\b/g)) {
    const k = r[1]!;
    if (k === x || kids.has(k)) continue;
    kids.add(k);
    const d = new RegExp(`(?:^|\\n)${k} = (.*)`).exec(program);
    if (d) todo.push(d[1]!);
  }
  return [...kids].some((k) => hasPrefix(scene, k) || scene.nodes.some((n) => n.key.startsWith(`${k}/~ghost`)));
}

export interface StreamOpts {
  library?: LibrarySpec;
  ghosts?: boolean;
  customComponents?: CustomComponentSpec[];
  /** Check for "ghost alongside node x" (element-only programs, not value statements). */
  elements?: boolean;
  width?: number;
  /** Zero rect on a node with a primitive is a violation on every frame. */
  zeroRect?: boolean;
  /** Runs after push, before layout; returning `true` signals a user action (e.g. tab click) and resets prior-frame tracking. */
  afterPush?(c: Core, text: string): boolean | void;
}

/**
 * Stream stability invariant after each push: once a node with a primitive appears, it never disappears or changes primitive; a ghost `x/~ghost` disappears
 * only when content for x appears (`allowed`); relative order of previously seen keys never changes; sceneProblems is empty; strict mode has no reference ghosts.
 * Returns violations (empty means pass), the core after end(), the final scene, and a reset(full) scene for comparison.
 */
export function streamCheck(program: string, chunks: string[], opts: StreamOpts = {}) {
  const { width = 400 } = opts;
  const ghosts = opts.ghosts ?? true; // default to ghosts enabled (core defaults to ghosts disabled)
  const c = createCore({ library: opts.library, ghosts, customComponents: opts.customComponents });
  const viol: string[] = [];
  let seen = new Map<string, string>();
  let prev: Scene | undefined, text = '', sawGhost = false, maxUp = 0;
  const compGhosts = new Set<string>(); // `P/ghost` — Image's own placeholder without src (not a reference ghost)
  for (const chunk of chunks) {
    c.push(chunk);
    text += chunk;
    const at = JSON.stringify(text.slice(-30));
    try {
      if (opts.afterPush?.(c, text)) { seen = new Map(); prev = undefined; }
      const scene = c.layout(width);
      for (const p of sceneProblems(scene)) viol.push(`${p} @${at}`);
      if (opts.zeroRect) for (const n of scene.nodes) if (n.primitive !== 'Ghost' && (!(n.rect.w > 0) || !(n.rect.h > 0))) viol.push(`zero rect ${n.key} ${n.primitive} @${at}`);
      for (const [k, p] of [...seen]) {
        const n = scene.nodes.find((x) => x.key === k);
        if (n) { if (n.primitive !== p) viol.push(`${k} changed primitive ${p} -> ${n.primitive} @${at}`); continue; }
        seen.delete(k); // disappearance is checked once, on the frame where it happened
        // Image without src renders Ghost at `P/ghost`, src arrives at `P/image`: Ghost -> Image replacement on the same path (components-content.test.ts)
        if (p === 'Ghost' && /\/ghost$/.test(k) && scene.nodes.some((x) => x.key === k.replace(/ghost$/, 'image') && x.primitive === 'Image')) continue;
        if (isFlowPart(scene, k)) continue; // inline-flow wrap continuation is layout; the first segment preserves stability
        const g = /^(.+)\/~ghost(#\d+)?$/.exec(k);
        if (!g) viol.push(`${k} disappeared @${at}`);
        else if (!allowed(scene, g[1]!, program)) viol.push(`ghost ${k} disappeared without content @${at}`);
      }
      for (const n of scene.nodes) {
        if (n.primitive !== 'Ghost') continue;
        sawGhost = true;
        if (!ghosts) { viol.push(`Ghost with ghosts:false ${n.key} @${at}`); continue; } // strict mode: no Ghost allowed, including Image without src
        if (/\/ghost$/.test(n.key)) { compGhosts.add(n.key); continue; } // must later be replaced by P/image (checked at the end)
        if (opts.elements && hasPrefix({ ...scene, nodes: scene.nodes.filter((x) => x !== n) }, n.key.replace(/\/~ghost.*$/, ''))) viol.push(`${n.key} remained alongside node @${at}`);
      }
      if (prev) { // relative order of previously seen keys never changes
        // Duplicate reference ghost across multiple slots: keys `x/~ghost`, `x/~ghost#2` are numbered in traversal order, so a new earlier ghost
        // renumbers the previous one (duplicate key contract adds #n suffix). Those keys do not preserve order.
        const dup = new Set([...scene.nodes, ...prev.nodes].map((n) => /^(.+\/~ghost)#\d+$/.exec(n.key)?.[1]).filter(Boolean));
        const skip = (k: string) => dup.has(k.replace(/#\d+$/, ''));
        const keys = new Set(scene.nodes.map((n) => n.key)), old = new Set(prev.nodes.map((n) => n.key));
        const a = prev.nodes.map((n) => n.key).filter((k) => keys.has(k) && !skip(k)), b = scene.nodes.map((n) => n.key).filter((k) => old.has(k) && !skip(k));
        if (a.join('\n') !== b.join('\n')) viol.push(`key order changed @${at}`);
        for (const n of prev.nodes) { // nodes do not jump upward when a ghost is replaced by content (Bar excluded: bar rect changes with data)
          const m = n.primitive === 'Ghost' ? undefined : scene.nodes.find((x) => x.key === n.key);
          if (m && !n.key.includes('/bar/') && n.primitive !== 'Bar') maxUp = Math.max(maxUp, n.rect.y - m.rect.y);
        }
      }
      for (const n of scene.nodes) if (!seen.has(n.key)) seen.set(n.key, n.primitive);
      prev = scene;
    } catch (e) { viol.push(`threw ${String(e)} @${at}`); }
  }
  c.end();
  const final = c.layout(width);
  for (const k of compGhosts) { // Image placeholder must be replaced by an Image by program end
    if (final.nodes.some((n) => n.key === k) && !final.nodes.some((n) => n.key === k.replace(/ghost$/, 'image'))) viol.push(`${k}: placeholder without image in final scene`);
  }
  const ref = createCore({ library: opts.library, ghosts, customComponents: opts.customComponents });
  ref.reset(chunks.join(''));
  return { viol, core: c, final, ref: ref.layout(width), sawGhost, maxUp };
}

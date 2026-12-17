// Ghost placeholders for unresolved references: lang-core drops unresolved refs from arrays, so we recover their positions by re-parsing affected statements.
import { autoClose, isElementNode, parseExpression, split, tokenize, walkAST, type ASTNode } from '@openuidev/lang-core';
import type { LibrarySpec } from '../../../contracts/index.js';
import type { El, VNode } from '../types';
import { streamText } from '../runtime/runtime';

type Kind = 'block' | 'line' | 'chart';
/** Slot entry (array element or single prop): `id` is the real child's componentId; `ref` is the ghost name when absent; `at` is the array index. */
export interface Entry { id?: string; ref?: string; kind: Kind; at: number; any?: boolean }
/**
 * Slots keyed by `${componentId}:${prop}`; `seen` tracks placed ghost names (sticky into next frame); `live` tracks refs with real children;
 * `order` holds ghost-free slots containing an inline call that itself has ghosts (lang-core may drop that call; needed to position its ghosts);
 * `holders` maps statement parents with unresolved children to the referencing slot (`id:prop`);
 * `drawn` records slots whose children were requested via `ctx.children`;
 * `rendered` records componentIds rendered via `ctx.children` (hosts prefixed with `!` like Modal/Carousel hide children themselves).
 */
export interface GhostPlan { slots: Map<string, Entry[]>; lost: string[]; seen: Set<string>; live: Set<string>; holders: Map<string, string>; order: Map<string, Entry[]>; drawn: Set<string>; rendered: Set<string>; used: Set<string> }

// Trailing partial identifier (`Stack([hea`): still growing, so emitting a ghost key now would vanish on the next character.
const tailIdent = (text: string) => /[A-Za-z_]\w*$/.exec(text)?.[0];
const hasPrim = (v: VNode): boolean => !!v.primitive || !!v.flow || !!v.children?.some(hasPrim);
// Equivalent to lang-core's internal isComponentCall: built-in calls parse as Ref rather than Comp;
// Action, Query, and Mutation parse as Comp but are not components. Cached purely by name.
const compNames = new Map<string, boolean>();
export const isComponentName = (name: string): boolean => {
  if (!compNames.has(name)) {
    let ok = false;
    try { ok = !['Action', 'Query', 'Mutation'].includes(name) && parseExpression(tokenize(`${name}()`)).k === 'Comp'; } catch { /* not a call */ }
    compNames.set(name, ok);
  }
  return compNames.get(name)!;
};
type Call = Extract<ASTNode, { k: 'Comp' }>;
const isCall = (n: ASTNode): n is Call => n.k === 'Comp' && !n.fn && isComponentName(n.name);
const TEXTY = /title|head|text|label|note|caption|status|desc|sub/i, NEIGH = /^(TextContent|CardHeader|InlineHeader|Text|BoldText|Tag|Button|IconButton)$/;

/** Child slots containing unresolved (or sticky) references: re-parses only statements referencing those names. */
export function unresolvedSlots(text: string, unresolved: string[], schema: LibrarySpec['schema'], streaming = false, sticky: string[] = [], refs = new Set<string>(), holders = new Map<string, string>(), used = new Set<string>(), order = new Map<string, Entry[]>()): Map<string, Entry[]> {
  const open = new Set(unresolved), names = new Set([...unresolved, ...sticky]), tail = streaming ? tailIdent(text) : undefined;
  const slots = new Map<string, Entry[]>();
  const stmts = split(tokenize(autoClose(text).text)), byId = new Map(stmts.map((s) => [s.id, s]));
  // Statements mentioning target names may be dropped parents: also inspect their referrers to know whether they are visible.
  const parents = new Set(stmts.filter((s) => s.tokens.some((t) => typeof t.v === 'string' && names.has(t.v))).map((s) => s.id));
  // Unreferenced parents (defined before root) are unreachable, so skip emitting fallback ghosts for their children. Trailing partial identifiers do not count as references.
  stmts.forEach((st, si) => { for (const t of st.tokens) if (typeof t.v === 'string' && t.v !== st.id && parents.has(t.v) && !(si === stmts.length - 1 && t.start !== undefined && t.start === text.length - t.v.length)) used.add(t.v); });
  const exprs = new Map<string, ASTNode | undefined>();
  const expr = (id: string) => (exprs.has(id) || exprs.set(id, byId.has(id) ? parseExpression(byId.get(id)!.tokens) : undefined), exprs.get(id));
  // Reference -> { real child id, ghost name }; follows aliases `x = y`, skips self-references and non-component calls.
  const classify = (r: string, own: string): Pick<Entry, 'id' | 'ref' | 'any'> | null => {
    if (!open.has(r) && !sticky.includes(r)) return { id: r }; // resolved ref: skip parsing its statement for performance
    const chain = [r];
    // Broken statement (`t9 =`) parses as Null without a null token: treat as empty so its ghost stays visible.
    const val = (n: string) => { const x = expr(n); return x?.k === 'Null' && !byId.get(n)!.tokens.some((t) => t.t === 12) ? undefined : x; };
    let ex = val(r);
    while (ex?.k === 'Ref' && chain.length < 8 && !chain.includes(ex.n)) { chain.push(ex.n); ex = val(ex.n); }
    if (chain.includes(own)) return null;
    if (ex && !isCall(ex)) return { any: true }; // ternary or literal behind reference: child has another componentId, allow fallback match
    return { id: ex ? chain.at(-1) : undefined, ref: chain.some((n) => open.has(n) || sticky.includes(n)) ? r : undefined };
  };
  let lastFound: Entry[] = [];
  const plain = new Map<string, Entry[]>(); // slots without direct ghosts
  stmts.forEach((st, si) => {
    if (byId.get(st.id) !== st || !st.tokens.some((t) => typeof t.v === 'string' && (names.has(t.v) || parents.has(t.v)))) return;
    const top = expr(st.id)!, ids = new Map<ASTNode, string>(), found: Entry[] = [];
    let n = 0;
    walkAST(top, (node) => { // numbering matches lang-core: preorder within statement
      if (node.k === 'Ref' && names.has(node.n)) refs.add(node.n); // ref outside child slot (scalar, Member): no ghost
      if (isCall(node)) ids.set(node, node === top ? st.id : `${st.id}.${n++}`);
    });
    for (const [node, id] of ids) {
      const keys = Object.keys(schema.$defs?.[(node as Call).name]?.properties ?? {});
      (node as Call).args.forEach((a, i) => {
        // Carousel slides are nested arrays: expose each slide as slot `slide<N>` (Carousel requests the active slide).
        const groups: [string | undefined, ASTNode[]][] = (node as Call).name === 'Carousel' && a.k === 'Arr' ? a.els.map((s, j) => [`slide${j}`, s.k === 'Arr' ? s.els : []]) : [[keys[i], a.k === 'Arr' ? a.els : [a]]];
        for (const [key, els] of groups) for (const x of els) walkAST(x, (e) => { if (e.k === 'Ref' && e.n !== st.id && parents.has(e.n)) holders.set(e.n, `${/^(Modal|Carousel)$/.test((node as Call).name) ? '!' : ''}${id}:${key}`); }); // keeps last holder per name
        for (const [key, els] of groups) {
          const entries: Entry[] = [];
          els.forEach((e, at) => {
            let c = e.k === 'Ref' ? classify(e.n, st.id) : isCall(e) ? { id: ids.get(e) } : /^(Str|Num|Bool|Null|Obj)$/.test(e.k) ? null : {};
            // Incomplete or dropped parent inside a Modal slot (`f = Form("f", bs, [f`): hold its own ghost in place so child ghosts don't jump to root end.
            if (e.k === 'Ref' && c && !c.ref && (node as Call).name === 'Modal' && parents.has(e.n) && byId.get(e.n)!.tokens.some((t) => typeof t.v === 'string' && names.has(t.v))) c = { id: e.n, ref: e.n };
            // `any`: alias or ternary produces a child with a different componentId — pick next unclaimed child in order.
            if (c) entries.push({ ...c, kind: 'block', at, any: c.any || e.k !== 'Comp' && (e.k !== 'Ref' || c.id !== undefined) });
          });
          if (key === undefined) continue;
          if (!entries.some((e) => e.ref)) { if (entries.some((e) => e.id?.includes('.'))) plain.set(`${id}:${key}`, entries); continue; } // keep ghost-free slot if an inline child could be dropped (see childrenOf)
          const texty = els.some((e) => isCall(e) && NEIGH.test(e.name)) || /^(Buttons|TagBlock|Chips)$/.test((node as Call).name);
          for (const e of entries) if (e.ref) { e.kind = /chart|graph|plot/i.test(e.ref) ? 'chart' : texty || TEXTY.test(e.ref) ? 'line' : 'block'; found.push(e); }
          slots.set(`${id}:${key}`, [...(slots.get(`${id}:${key}`) ?? []), ...entries]);
        }
      });
    }
    if (si === stmts.length - 1) lastFound = found;
  });
  // Keep a ghost-free slot only when an inline child owns slots with ghosts (lang-core may have dropped that inline call).
  const owners = new Set([...slots.keys()].map((k) => k.split(':')[0]));
  for (const [k, es] of plain) if (!slots.has(k) && es.some((e) => owners.has(e.id))) order.set(k, es);
  // Suppress ghost for an identifier currently being typed at the end of the last statement (bare `intro` without `=` is a new statement, not a ref).
  const last = stmts.at(-1);
  if (tail && last && last.tokens.some((t) => t.v === tail && (t.start === undefined || t.start === text.length - tail.length))) {
    const e = lastFound.findLast((x) => x.ref === tail);
    if (e) e.ref = undefined;
  }
  return slots;
}

const HEIGHT = { block: 6, line: 3, chart: 25 };
const ghost = (plan: GhostPlan, ref: string, id: string, kind: Kind): VNode => {
  plan.seen.add(ref);
  return { id, owner: `${ref}/~ghost`, primitive: 'Ghost', props: { kind }, style: { h: HEIGHT[kind], minW: 8 } }; // minW prevents 0 width in flex rows without grow
};

/**
 * `Ctx.children`: returns real children and ghosts in source array order, matching children to slots by componentId.
 * When `plan` is undefined, ghost placeholders are disabled (strict mode).
 */
export function childrenOf(plan: GhostPlan | undefined, el: El, prop: string, render: (c: El) => VNode): VNode[] {
  plan?.drawn.add(`${el.componentId}:${prop}`);
  const v = el.props[prop], arr = (Array.isArray(v) ? v : v === undefined ? [] : [v]).filter(isElementNode) as El[];
  const entries = plan?.slots.get(`${el.componentId}:${prop}`) ?? plan?.order.get(`${el.componentId}:${prop}`) ?? arr.map((a, at): Entry => ({ id: a.componentId, kind: 'line', at }));
  const claimed = new Set(entries.map((e) => e.id)), queue = new Map<string, El[]>(), used = new Set<El>(), out: VNode[] = [];
  for (const a of arr) queue.set(a.componentId!, [...(queue.get(a.componentId!) ?? []), a]);
  const real = (a: El, id: string) => {
    used.add(a);
    plan?.rendered.add(a.componentId!);
    const node = render(a);
    // Ref already resolved to a statement element (no dot in componentId), but renders empty (`x = Stack(`): keep ghost until first primitive appears.
    return plan && !a.componentId?.includes('.') && !hasPrim(node) ? ghost(plan, a.componentId!, id, 'line') : { ...node, id };
  };
  for (const e of entries) {
    let a = e.id === undefined ? undefined : queue.get(e.id)?.shift();
    if (!a && e.any && !e.ref) a = arr.find((x) => !used.has(x) && !claimed.has(x.componentId!));
    if (a) { if (e.ref) plan?.live.add(e.ref); out.push(real(a, String(e.at))); }
    else if (plan && e.ref) out.push(ghost(plan, e.ref, String(e.at), e.kind));
    // Inline call dropped by lang-core (missing required prop, e.g. `Form("f", b4, [])` with unresolved b4): place its direct slot ghosts in position rather than at root end to preserve key order.
    else if (plan && e.id?.includes('.') && !e.any)
      for (const [, es] of [...plan.slots].filter(([k]) => k.startsWith(`${e.id}:`)).sort(([a], [b]) => +a.endsWith(':buttons') - +b.endsWith(':buttons'))) for (const g of es) if (g.ref && !plan.live.has(g.ref)) out.push(ghost(plan, g.ref, `${e.at}.${out.length}`, g.kind));
  }
  arr.forEach((a, i) => { if (!used.has(a)) out.push(real(a, String(entries.length + i))); }); // unmatched dynamic children (e.g. ternaries) go at the end
  return out;
}

/** Build the ghost plan for one frame; skips re-parsing when both unresolved and sticky sets are empty. On parse failure, falls back to root-level ghosts. */
export function ghostPlan(text: string, unresolved: string[], sticky: Set<string>, schema: LibrarySpec['schema']): GhostPlan {
  const plan: GhostPlan = { slots: new Map(), lost: [], seen: new Set(), live: new Set(), holders: new Map(), order: new Map(), drawn: new Set(), rendered: new Set(), used: new Set() };
  if (!unresolved.length && !sticky.size) return plan;
  text = streamText(text);
  const tail = tailIdent(text), refs = new Set<string>();
  try {
    plan.slots = unresolvedSlots(text, unresolved, schema, true, [...sticky], refs, plan.holders, plan.used, plan.order);
    plan.lost = unresolved.filter((r) => !refs.has(r)); // ref not found in any parsed statement
  } catch {
    plan.lost = unresolved;
  }
  plan.lost = plan.lost.filter((r) => r !== tail);
  return plan;
}

/** Fallback ghosts: unresolved names not matched to a slot or whose parent was dropped by lang-core are appended as Ghost blocks at root end. */
export function finishPlan(plan: GhostPlan, root: El | null, sticky: ReadonlySet<string> = new Set()): VNode[] {
  const placed = new Set<string>([...plan.seen, ...plan.live]), present = new Set<string>();
  const todo: unknown[] = plan.slots.size ? [root] : []; // iterative stack instead of recursion: runs before depth clamping
  while (todo.length) {
    const v = todo.pop();
    if (Array.isArray(v)) for (const x of v) todo.push(x);
    else if (isElementNode(v)) { present.add(v.componentId!); for (const x of Object.values(v.props)) todo.push(x); }
  }
  // Skip parents already in the tree that don't render children via ctx.children (e.g. Tabs.items), hidden hosts (inactive tab, closed modal),
  // and parents that already have their own ghost (`form = Form(…)`). A dropped parent's host is visible if its slot was drawn or the host itself rendered (charts, Table, lists use elsOf).
  const shown = (h?: string) => { const k = h?.replace(/^!/, ''), o = k?.split(':')[0]; return !h || plan.drawn.has(k!) || (!h.startsWith('!') && (plan.rendered.has(o!) || o === root?.componentId)); };
  const slotRefs = [...plan.slots].filter(([k]) => { const p = k.split(':')[0]!; return !/:slide[1-9]\d*$/.test(k) && !present.has(p) && !plan.seen.has(p.split('.')[0]!) && (p.split('.')[0] === root?.componentId || plan.used.has(p.split('.')[0]!)) && shown(plan.holders.get(p.split('.')[0]!)); }).flatMap(([, es]) => es).filter((e) => e.ref).map((e) => e.ref!);
  // Keep sticky ghosts from the previous frame if their element is in the tree but not yet rendered (e.g. inside an inactive tab).
  const held = [...sticky].filter((n) => present.has(n) && !plan.rendered.has(n));
  return [...new Set([...plan.lost, ...slotRefs, ...held])].filter((n) => !placed.has(n)).map((n) => ghost(plan, n, '', 'block'));
}

// Wiring: text -> runtime -> components -> layout -> Scene; dispatch, focus, and post-end() errors.
import { isReactiveAssign, mergeStatements, parseStructuredRules, resolveStateField, split, tokenize, validate, type ActionEvent } from '@openuidev/lang-core';
import type { RendererView } from '@openuidev/lang-core/runtime';
import spec from '../../../../spec/openui-library.json';
import type { Core, CoreError, CreateCore, CustomComponentSpec, Kit, Scene } from '../../../contracts/index.js';
import { customComponent } from '../components/custom';
import { registryFor, renderElement } from '../components/index';
import { layoutScene, stubKit } from '../layout/index';
import { createRuntime, extendLibrarySpec, type Runtime } from '../runtime/index';
import type { Ctx, El, Handlers, VNode } from '../types';
import { childrenOf, finishPlan, ghostPlan, type GhostPlan } from './ghosts';
import { dependencies, type Deps } from './telemetry';

// Subscriber exceptions belong to the host: isolate them so other subscribers still run and program errors stay clean.
const safe = <A extends unknown[]>(cbs: Set<(...a: A) => void>, ...args: A) => {
  for (const cb of [...cbs]) {
    try { cb(...args); } catch (e) { console.error('[core] host subscriber threw', e); }
  }
};

const toHost = (e: ActionEvent): { action: string; args: unknown[]; event: ActionEvent } => ({
  ...(e.type === 'continue_conversation' ? { action: 'ToAssistant', args: [e.humanFriendlyMessage, e.params.context] }
  : e.type === 'open_url' ? { action: 'OpenUrl', args: [e.params.url] }
  : { action: e.type, args: [e.params] }),
  event: e,
});

export const createCore: CreateCore = (opts = {}) => {
  const ghosts = opts.ghosts === true; // diagnostic ghost mode: disabled by default
  const baseLib = opts.library ?? spec;
  const baseComponents = registryFor(baseLib);
  // Custom .riv components: throws on invalid spec before mutating state
  const build = (customs: CustomComponentSpec[]) => ({
    lib: customs.length ? extendLibrarySpec(baseLib, customs) : baseLib,
    comps: { ...baseComponents, ...Object.fromEntries(customs.map((c) => [c.name, customComponent(c)])) },
  });
  let customs = opts.customComponents ?? [];
  let { lib: library, comps: components } = build(customs);
  const changeCbs = new Set<() => void>();
  const hostCbs = new Set<(a: { action: string; args: unknown[]; event: ActionEvent }) => void>();
  const locals = new Map<string, unknown>();
  // Duplicate copies of the same componentId under one parent are numbered by render order (insert/filter shifts local state).
  const localSeen = new Map<string, number>(); // per frame: occurrences of componentId under this parent instance
  let scope = ''; // current instance path of componentIds from root; second and later copies under the same parent get #n
  // Field key (form + name) by componentId and ownership: during streaming, `name` or `$binding` can arrive after user input.
  const fieldKeys = new Map<string, { form?: string; name: string; bind?: string }>();
  const saved = new Map<string, { key: string; prior: unknown }>(); // componentId -> binding where input was migrated, plus its previous value
  const wrote = new Map<string, string>(); // componentId -> key written by the user through this field (only user edits are migrated)
  let actionErrors: CoreError[] = [];
  let frameErrors: CoreError[] = []; // per-frame render errors: reset on every redraw so they never accumulate
  let skipping = false; // broken patch: ignore remaining chunks until done
  let patchErrors: CoreError[] = []; // patch parse/merge failure; cleared on next patch or reset
  let rt: Runtime;
  let text = '';
  let patch = '';
  let base = ''; // program text at the start of the patch
  let lastPart = ''; // already-merged prefix of the patch
  let armed = false; // after `=` in a patch, the next statement's body has not started yet
  let seen = 0; // statement count in the patch on the previous parse
  let applied = ''; // text after the last patch merge
  let ended = false;
  let phase: 'idle' | 'streaming' | 'settled' = 'idle'; // StreamTelemetry without error (derived in layout) or stalled (host clock)
  let patched = new Set<string>(); // statements actually modified by the last patch: matching scene nodes get justPatched
  let known: Map<string, string> | undefined; // sigs(text) after last patch merge; reset on push/reset
  let ticks = 0; // change notification counter so patch only notifies on phase change when text did not already notify
  let scan: ReturnType<typeof scanner>; // bracket nesting depth of accumulated text; skip parsing beyond limit
  let good = ''; // last prefix within nesting limit, kept visible if deeper input arrives
  let focused: string | null = null;
  let sticky = new Set<string>(); // ghost names from previous frame, held until the reference renders
  let kit: Kit = stubKit();
  let dirty = true;
  let busy = 0; // inside dispatch: coalesce updates into a single subscriber notification at the end
  let moved = false; // field migrated this frame: other readers of the variable already evaluated, so trigger one more frame
  let drawing = false; // ignore runtime subscription callbacks fired during redraw
  let width = 360;
  let cache: { scene: Scene; handlers: Map<string, Handlers>; width: number; kit: Kit } | null = null;

  const changed = () => {
    if (drawing) return;
    dirty = true;
    ticks++;
    if (!busy) safe(changeCbs);
  };
  const rescan = () => { scan = scanFeed(scanner(), text); good = scan.bad ? text.slice(0, scan.cut) : text; };
  const mkRuntime = (restore?: Record<string, unknown>) => {
    rt = createRuntime({ spec: library, tools: opts.tools, functions: opts.functions, restore, onAction: (e) => safe(hostCbs, toHost(e)) });
    rt.subscribe(changed);
  };
  const start = (program: string) => {
    rt?.dispose();
    mkRuntime();
    text = program;
    rescan();
    patch = '';
    ended = false;
    phase = program ? 'settled' : 'idle';
    known = undefined;
    patched = new Set();
    actionErrors = [];
    patchErrors = [];
    skipping = false;
    locals.clear();
    fieldKeys.clear();
    wrote.clear();
    saved.clear();
    cache = null; // old program handlers must not be reachable after reset
    focused = null;
    sticky = new Set();
  };

  // Single open Select menu: interacting with any node other than the open Select or its MenuItems closes it via its click handler.
  // MenuItems immediately follow their Select in scene.nodes.
  const closeMenus = (target: string) => {
    const nodes = cache?.scene.nodes ?? [];
    nodes.forEach((n, i) => {
      if (n.primitive !== 'Select' || !n.props.open || n.key === target) return;
      for (let j = i + 1; nodes[j]?.primitive === 'MenuItem'; j++) if (nodes[j]!.key === target) return;
      cache?.handlers.get(n.key)?.click?.();
    });
  };

  // Frame telemetry: component Query/Mutation dependencies and live request status; omitted when no Query/Mutation exists.
  let tele: { deps: Map<string, Deps>; view: RendererView } | undefined;
  const MUT = { idle: 0, success: 1, error: 2, loading: 3 } as const; // multiple mutations on one button: highest-priority status wins
  const withTelemetry = (el: El, node: VNode): VNode => {
    const d = el.componentId ? tele?.deps.get(el.componentId) : undefined;
    if (!d) return node;
    const snap = tele!.view.queryManager.getSnapshot();
    const props: Record<string, string | number | boolean> = {};
    if (d.q.size) {
      props.loading = [...d.q].some((id) => snap.__openui_loading.includes(id));
      props.refetching = [...d.q].some((id) => snap.__openui_refetching.includes(id));
    }
    if (d.m.size && node.primitive === 'Button') {
      const st = [...d.m].map((id) => tele!.view.queryManager.getMutationResult(id)?.status ?? 'idle').reduce((a, b) => (MUT[b] > MUT[a] ? b : a), 'idle' as keyof typeof MUT);
      props.mutationStatus = st === 'loading' ? 'pending' : st;
    }
    // For wrapper components without a root primitive (e.g. TextContent), apply telemetry props to own primitive nodes, not nested components (owner).
    const put = (n: VNode): VNode => n.props ? { ...n, props: { ...n.props, ...props } }
      : { ...n, children: n.children?.map((c) => (c.owner ? c : put(c))) };
    return Object.keys(props).length ? put(node) : node;
  };
  const draw = (c: El, ctx: Ctx) => withTelemetry(c, renderElement(c, ctx, components));

  // "Touched" key: binding, else form + name, else component instance (unnamed unbound fields never share keys)
  const touchKey = (bind: string | undefined, form: string | undefined, name: string | undefined, id: string | undefined) =>
    `touched\0${bind ?? (name ? `${form}\0${name}` : `#${id}`)}`;
  let tail: string | undefined; // statement still streaming on this frame (Ctx.tail)
  const makeCtx = (view: RendererView, streaming: boolean, formName?: string, plan?: GhostPlan, submit?: () => void, bad?: { error?: string; touch(): void }[]): Ctx => {
    const ctx: Ctx = {
      report: (e) => { if (e.code !== 'max-depth' || !frameErrors.some((x) => x.code === e.code)) frameErrors.push(e); }, // record max-depth once per frame
      streaming,
      ghosts,
      tail,
      formName,
      submit,
      children: (el, prop) => childrenOf(plan, el, prop, (c) => {
        const up = scope, p = `${up}/${c.componentId}`, n = (localSeen.get(p) ?? 0) + 1;
        localSeen.set(p, n);
        scope = n === 1 ? p : `${p}#${n}`;
        try { return draw(c, ctx); } finally { scope = up; }
      }),
      action: (el, prop, label) => {
        const plan = el.props[prop];
        if (plan === undefined) return undefined;
        return () => {
          // Validate form only on primary buttons with form-submitting actions (ToAssistant, custom_action, mutation, or null); @Reset/@Set/@OpenUrl always run.
          const steps = (plan as { steps?: { type: string; refType?: string; targets?: string[] }[] } | null)?.steps ?? []; // action: null for buttons without an action
          const bare = plan === null; // null triggers validation; empty steps[] (e.g. @Reset with no targets) skips validation
          if (bad?.length && el.typeName === 'Button' && (el.props.variant ?? 'primary') === 'primary'
            && (bare || steps.some((x) => x.type === 'continue_conversation' || x.type === 'custom_action' || (x.type === 'run' && x.refType === 'mutation')))) return bad.forEach((b) => b.touch());
          for (const x of steps) if (x.type === 'reset') for (const t of x.targets ?? []) locals.delete(`touched\0${t}`); // reset fields become untouched again
          // Do not await; surface rejections as program runtime errors without crashing the host.
          (async () => view.triggerAction(label, formName, plan as never))().catch((e: unknown) => {
            actionErrors.push({ code: 'runtime-error', message: e instanceof Error ? e.message : String(e) });
            changed();
          });
        };
      },
      openUrl: (url) => () => safe(hostCbs, toHost({ type: 'open_url', params: { url }, humanFriendlyMessage: url })),
      field: (el, name, valueProp = 'value') => {
        const resolve = () => resolveStateField(name, el.props[valueProp], view.store, view.evaluationContext,
          (n) => view.getFieldValue(formName, n), (n, v) => view.setFieldValue(formName, el.typeName.toLowerCase(), n, v));
        let f = resolve();
        const id = el.componentId;
        if (id) {
          const bind = isReactiveAssign(el.props[valueProp]) ? (el.props[valueProp] as { target: string }).target : undefined;
          const prev = fieldKeys.get(id);
          const cur = bind ?? `${formName}\0${name}`;
          fieldKeys.set(id, { form: formName, name, bind });
          if (prev) {
            // Carry touched state along when streaming completes the field's name or binding after an earlier blur.
            const tw = touchKey(prev.bind, prev.form, prev.name, id), tc = touchKey(bind, formName, name, id);
            const partial = prev.bind ? bind !== undefined && !(prev.bind in (rt.parseResult()?.stateDeclarations ?? {})) : bind !== undefined || !prev.name; // previous key was incomplete, not a shifted sibling field
            if (partial && tw !== tc && locals.get(tw) === true && !locals.has(tc)) { locals.delete(tw); locals.set(tc, true); }
            const was = prev.bind ?? `${prev.form}\0${prev.name}`;
            const old = prev.bind ? view.store.get(prev.bind) : view.getFieldValue(prev.form, prev.name);
            const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
            // Migrate user-entered input across streaming key completion: name -> name, name -> binding, or partial undeclared binding (`$ma`) -> full binding.
            // Declared variables are left alone unless they were temporarily used as a prefix target (in which case their prior value is restored).
            const open = prev.bind ? bind !== undefined && (saved.get(id)?.key === prev.bind || !(prev.bind in (rt.parseResult()?.stateDeclarations ?? {}))) : bind !== undefined || empty(view.getFieldValue(formName, name));
            if (was !== cur && wrote.get(id) === was && !empty(old) && open) {
              // User input takes precedence over the new binding's declared default value.
              const s0 = saved.get(id), back = prev.bind && s0?.key === prev.bind ? s0.prior : undefined;
              if (bind !== undefined) { saved.set(id, { key: bind, prior: view.store.get(bind) }); f.setValue(old); } else view.setFieldValue(formName, el.typeName.toLowerCase(), name, old);
              // Store has no delete API, so clear old binding back to prior/undefined.
              if (prev.bind) view.store.set(prev.bind, back);
              else if (prev.form) { const rest = { ...(view.store.get(prev.form) as Record<string, unknown>) }; delete rest[prev.name]; view.store.set(prev.form, rest); } else view.store.set(prev.name, undefined);
              wrote.set(id, cur);
              moved = true;
              f = resolve();
            }
          }
        }
        return { get value() { return f.value; }, set: (v) => { const k = id && fieldKeys.get(id); if (k) wrote.set(id, k.bind ?? `${k.form}\0${k.name}`); f.setValue(v); } };
      },
      local: <T,>(el: El, name: string, initial: T) => {
        const key = `${el.componentId}:${name}@${scope}`;
        return [(locals.has(key) ? locals.get(key) : initial) as T, (v: T) => { locals.set(key, v); changed(); }];
      },
      check: (el, value) => {
        const rules = el.props.rules == null ? [] : parseStructuredRules(el.props.rules);
        const err = rules.length ? validate(value, rules) : undefined;
        if (!err && !rules.length) return { error: undefined, touch: () => {} }; // no rules means no touched state needed
        // Key touched state by field identity (binding or form + name) just like ctx.field, so inserting a field via patch does not shift it.
        const v = el.props.value, k = touchKey(isReactiveAssign(v) ? (v as { target: string }).target : undefined, formName, el.props.name as string | undefined, el.componentId);
        const touched = locals.get(k) === true;
        const touch = () => { if (!touched) { locals.set(k, true); changed(); } };
        if (err) bad?.push({ error: err, touch });
        return { error: touched ? err : undefined, touch };
      },
      within: (name, go) => makeCtx(view, streaming, name, plan, go, []),
    };
    return ctx;
  };

  const RUNTIME_CODES = new Set<string>(['tool-error', 'tool-not-found', 'mcp-error', 'runtime-error']);
  const collect = () => [...rt.errors(), ...actionErrors, ...frameErrors, ...patchErrors, ...(scan.bad ? [{ code: 'parse-exception' as const, message: 'Parser crashed: text nested deeper than 1000 brackets' }] : [])];
  // Whitespace-insensitive statement token signature for detecting real edits
  const sigs = (t: string) => new Map(split(tokenize(t)).map((s) => [s.id, s.tokens.map((k) => `${k.t}:${k.v ?? ''}`).join(' ')]));
  const layout = (w: number): Scene => {
    width = w;
    if (cache && !dirty && cache.width === w && cache.kit === kit) return cache.scene;
    drawing = true;
    frameErrors = [];
    localSeen.clear();
    scope = '';
    try {
      const src = scan.bad ? good : text;
      tail = !ended && !src.endsWith('\n') ? /(?:^|\n)[ \t]*([$\w]+)[ \t]*=[^\n]*$/.exec(src)?.[1] : undefined;
      const { root, view } = rt.draw(src, !ended);
      const plan = ghosts && !ended ? ghostPlan(src, rt.parseResult()?.meta.unresolved ?? [], sticky, library.schema) : undefined;
      const pr = rt.parseResult();
      const qs = pr?.queryStatements.map((x) => x.statementId) ?? [], ms = pr?.mutationStatements.map((x) => x.statementId) ?? [];
      tele = qs.length || ms.length ? { deps: dependencies(src, qs, ms), view } : undefined;
      const top = root && draw(root, makeCtx(view, !ended, undefined, plan));
      const extra = plan ? finishPlan(plan, root, sticky) : [];
      sticky = plan?.seen ?? new Set();
      const vnode = top && extra.length ? { ...top, children: [...(top.children ?? []), ...extra] } : top;
      const { deep, ...laid } = layoutScene(vnode, w, kit);
      if (deep && !frameErrors.some((x) => x.code === 'max-depth')) frameErrors.push({ code: 'max-depth', message: deep });
      // Stream error phase only reflects generation errors (parse, validation, patch), not runtime tool/action failures.
      const errs = ended ? [...rt.errors().filter((e) => !RUNTIME_CODES.has(e.code)), ...frameErrors, ...patchErrors, ...(scan.bad ? [scan] : [])] : [];
      const keys: string[] = [];
      for (const n of laid.scene.nodes) if (patched.has(/^[^/.#]*/.exec(n.key)![0])) { n.justPatched = true; keys.push(n.key); } // key = componentId[/…][#n]; componentId = statement or statement.n (inline)
      laid.scene.stream = { phase: phase === 'settled' && errs.length ? 'error' : phase, ...(keys.length ? { patchedKeys: keys } : {}) };
      cache = { ...laid, width: w, kit };
      dirty = false;
      if (focused !== null && !cache.scene.nodes.some((n) => n.key === focused)) focused = null; // focused node disappeared (patch, tab switch)
    } finally {
      drawing = false;
    }
    if (moved) { moved = false; dirty = true; return layout(w); }
    return cache.scene;
  };

  // Incremental patching: always mergeStatements(base, patchPrefix) rather than stacking merges, so the result is independent
  // of chunk boundaries. Statement boundaries come from the language tokenizer/splitter (handling brackets, strings, multiline ternaries).
  // All statements except the last are merged incrementally (its boundary is tentative until the next statement starts or `done` arrives).
  // Any `push` arriving mid-patch appends to `base`, and the patch merges against that updated text.
  //
  // Bracket nesting guard: tracks depth outside strings and `#`/`//` comments, separately inside and outside code fences
  // (lang-core extracts fenced blocks when present, else parses all text). Rejecting >1000 nested brackets prevents deterministic
  // stack overflow inside lang-core's parser/mergeStatements (~2100 brackets). Scanner runs incrementally in O(chunk) per push.
  const scanner = () => {
    const part = () => ({ d: 0, q: '', esc: false, cm: false, sl: false });
    // `all` tracks whole text ignoring fences (a fence inside a multiline string does not hide code); mode: 0 outside fence, 1 info line, 2 inside fence
    return { out: part(), in: part(), all: part(), mode: 0 as 0 | 1 | 2, bt: 0, bad: false, n: 0, cut: 0 }; // n = chars scanned, cut = index of first bracket exceeding limit
  };
  type Scan = ReturnType<typeof scanner>;
  const step = (p: Scan['out'], c: string) => {
    if (p.cm) { if (c === '\n') p.cm = false; return false; }
    if (p.q) { if (p.esc) p.esc = false; else if (c === '\\') p.esc = true; else if (c === p.q) p.q = ''; return false; }
    if (c === '/') { if (p.sl) { p.cm = true; p.sl = false; } else p.sl = true; return false; }
    p.sl = false;
    if (c === '"' || c === "'") p.q = c;
    else if (c === '#') p.cm = true;
    else if (c === '(' || c === '[' || c === '{') return ++p.d > 1000;
    else if ((c === ')' || c === ']' || c === '}') && p.d > 0) p.d--;
    return false;
  };
  const scanFeed = (z: Scan, t: string) => {
    for (let i = 0; i < t.length && !z.bad; i++) {
      const c = t[i]!;
      let over = step(z.all, c);
      if (c === '`') {
        if (++z.bt === 3) { z.bt = 0; if (z.mode === 0) z.mode = 1; else if (z.mode === 2) { z.mode = 0; z.in.cm = false; z.in.sl = false; } }
      } else {
        z.bt = 0;
        if (z.mode === 1) { if (c === '\n') z.mode = 2; }
        else over = step(z.mode === 2 ? z.in : z.out, c) || over;
      }
      if (over) { z.bad = true; z.cut = z.n + i; }
    }
    if (!z.bad) z.n += t.length;
    return z;
  };
  const tooDeep = (t: string) => scanFeed(scanner(), t).bad;
  const applyPart = (chunk: string, done: boolean) => {
    if (patch === '') { base = applied = text; lastPart = ''; armed = false; seen = 0; }
    else if (text !== applied) { base += text.slice(applied.length); applied = text; }
    patch += chunk;
    if (tooDeep(patch)) throw new RangeError('patch nested deeper than 1000 brackets');
    let part = patch;
    if (!done) {
      // Completed prefix grows once the next statement gains a body (after its `=`): re-parse on non-whitespace chunks
      // from `=` (or fence) until a chunk without `=` increases the statement count.
      const eq = /[=`]/.test(chunk);
      if (eq) armed = true;
      if (!armed || !/\S/.test(chunk)) return;
      const clean = mergeStatements('', patch), stmts = split(tokenize(clean));
      if (!eq && stmts.length > seen) armed = false;
      seen = stmts.length;
      part = stmts.length > 1 ? clean.slice(0, stmts[stmts.length - 1]!.start) : '';
      if (!part || part === lastPart) return;
      lastPart = part;
    }
    const merged = mergeStatements(base, part);
    // mergeStatements strips a trailing "\n"; preserve it so a subsequent push doesn't glue onto the last line.
    const next = (base === '' || base.endsWith('\n')) && !merged.endsWith('\n') ? merged + '\n' : merged;
    const was = text;
    text = applied = next;
    if (done) patch = '';
    if (next !== was) {
      rescan();
      // Mark statements whose token signature changed; nodes belonging to other statements reading that value are not marked.
      const old = known ?? sigs(was);
      known = sigs(next);
      for (const [id, sig] of known) if (old.get(id) !== sig) patched.add(id);
    }
    if (done || next !== was) changed();
  };
  start('');
  return {
    push: (chunk) => { phase = 'streaming'; patched.clear(); known = undefined; text += chunk; if (!scan.bad) { scanFeed(scan, chunk); good = scan.bad ? text.slice(0, scan.cut) : text; } changed(); },
    end: () => { ended = true; phase = 'settled'; changed(); },
    reset: (program = '') => { start(program); ended = true; changed(); },
    // Deeply nested patches can overflow the stack in mergeStatements/split: record in errors(), reset patch buffer, keep last valid scene.
    applyPatch: (chunk, done) => {
      if (skipping) { skipping = !done; if (done) { phase = 'settled'; changed(); } return; } // ignore tail of a failed patch
      const t = ticks, stale = phase !== (done ? 'settled' : 'streaming') || (patch === '' && patched.size > 0);
      phase = done ? 'settled' : 'streaming';
      if (patch === '') { patchErrors = []; patched.clear(); } // a new patch resets the patched set
      try { applyPart(chunk, done); } catch (e) {
        patch = ''; lastPart = ''; armed = false; seen = 0; skipping = !done;
        patchErrors = [{ code: 'parse-exception', message: `Parser crashed: ${e instanceof Error ? e.message : String(e)}` }];
        changed();
      }
      if (ticks === t && stale) changed();
    },
    setKit: (k) => { kit = k; changed(); },
    layout,
    dispatch: (e) => {
      busy++;
      try {
        if (e.type === 'dismiss') {
          closeMenus('');
          const scrims = (cache?.scene.nodes ?? []).filter((n) => n.primitive === 'Scrim'); // Escape closes topmost Scrim (Modal, lightbox)
          if (scrims.length) cache?.handlers.get(scrims[scrims.length - 1]!.key)?.click?.();
        }
        else if (e.type === 'focus') { if (cache?.scene.nodes.some((n) => n.key === e.key)) { focused = e.key; closeMenus(e.key); } }
        else if (e.type === 'blur') { focused = focused === e.key ? null : focused; cache?.handlers.get(e.key)?.blur?.(); }
        else {
          if (e.type !== 'submit') closeMenus(e.key);
          const h = cache?.handlers.get(e.key);
          if (e.type === 'click') h?.click?.();
          else if (e.type === 'input') h?.input?.(e.value, e.caret, e.selectionEnd);
          else if (e.type === 'change') h?.change?.(e.value);
          else if (e.type === 'submit') h?.submit?.();
          else if (e.type === 'vmChange') h?.vmChange?.(e.prop, e.value);
          else if (e.type === 'vmEvent') h?.vmEvent?.(e.event, e.payload);
        }
      } finally { busy--; changed(); }
    },
    onChange: (cb) => { changeCbs.add(cb); return () => void changeCbs.delete(cb); },
    onHostAction: (cb) => { hostCbs.add(cb); return () => void hostCbs.delete(cb); },
    focusedKey: () => focused,
    errors: () => {
      if (!ended) return [];
      if (dirty) layout(width); // query errors only appear in runtime.errors() after a redraw
      return collect();
    },
    state: () => rt.state(),
    restoreState: (values) => { busy++; try { layout(width); rt.setState(values); } finally { busy--; } changed(); },
    // Appends specs onto existing set (replacing same-named entries); recreates runtime with store snapshot (preserving text, $state, and input), re-running Queries.
    registerCustomComponents: (specs) => {
      const all = [...customs.filter((c) => !specs.some((s) => s?.name === c.name)), ...specs];
      const next = build(all);
      const snap = rt.snapshot();
      rt.dispose();
      ({ lib: library, comps: components } = next);
      customs = all;
      mkRuntime(snap);
      cache = null;
      changed();
      return library;
    },
  } satisfies Core;
};

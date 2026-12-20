// Призраки неразрешённых ссылок (R-6 вариант б): lang-core выбрасывает ссылку из массива, позицию выводим переразбором.
import { autoClose, isElementNode, parseExpression, split, tokenize, walkAST, type ASTNode } from '@openuidev/lang-core';
import type { LibrarySpec } from '../../../contracts/index.js';
import type { El, VNode } from '../types';
import { streamText } from '../runtime/runtime';

type Kind = 'block' | 'line' | 'chart';
/** Элемент массива (или сам пропс): `id` — componentId настоящего ребёнка; `ref` — имя призрака, если ребёнка нет; `at` — позиция в массиве. */
export interface Entry { id?: string; ref?: string; kind: Kind; at: number; any?: boolean }
/** Слоты по `${componentId}:${prop}`; `seen` — имена поставленных призраков (липкие для следующего кадра), `live` — ссылки с настоящим ребёнком; `order` — слоты без призраков, где среди детей есть inline-вызов с призраками в своих слотах (он мог быть выброшен lang-core; нужны только для места призрака); `holders` — statement-родитель с неразрешёнными детьми → слот (`id:prop`), который на него ссылается;
 *  `drawn` — слоты, чьих детей кадр запросил (ctx.children);
 *  `rendered` — componentId детей, нарисованных через ctx.children; хозяин с `!` (Modal, Carousel) прячет детей сам. */
export interface GhostPlan { slots: Map<string, Entry[]>; lost: string[]; seen: Set<string>; live: Set<string>; holders: Map<string, string>; order: Map<string, Entry[]>; drawn: Set<string>; rendered: Set<string>; used: Set<string> }

// Недописанный хвост стрима (`Stack([hea`): его имя ещё растёт, ключ призрака исчез бы на следующем символе (AC-4).
const tailIdent = (text: string) => /[A-Za-z_]\w*$/.exec(text)?.[0];
const hasPrim = (v: VNode): boolean => !!v.primitive || !!v.flow || !!v.children?.some(hasPrim);
// Аналог isComponentCall из lang-core (наружу не экспортируется): встроенные вызовы (функции, шаги) парсятся не в Comp, а в Ref;
// Action, Query, Mutation парсятся в Comp, но компонентами не считаются. Кеш — чистая функция имени, не состояние программы.
const compNames = new Map<string, boolean>();
export const isComponentName = (name: string): boolean => {
  if (!compNames.has(name)) {
    let ok = false;
    try { ok = !['Action', 'Query', 'Mutation'].includes(name) && parseExpression(tokenize(`${name}()`)).k === 'Comp'; } catch { /* не вызов */ }
    compNames.set(name, ok);
  }
  return compNames.get(name)!;
};
type Call = Extract<ASTNode, { k: 'Comp' }>;
const isCall = (n: ASTNode): n is Call => n.k === 'Comp' && !n.fn && isComponentName(n.name);
const TEXTY = /title|head|text|label|note|caption|status|desc|sub/i, NEIGH = /^(TextContent|CardHeader|InlineHeader|Text|BoldText|Tag|Button|IconButton)$/;

/** Слоты-дети с неразрешёнными (и «липкими») ссылками: переразбор только statements, где эти имена встречаются. */
export function unresolvedSlots(text: string, unresolved: string[], schema: LibrarySpec['schema'], streaming = false, sticky: string[] = [], refs = new Set<string>(), holders = new Map<string, string>(), used = new Set<string>(), order = new Map<string, Entry[]>()): Map<string, Entry[]> {
  const open = new Set(unresolved), names = new Set([...unresolved, ...sticky]), tail = streaming ? tailIdent(text) : undefined;
  const slots = new Map<string, Entry[]>();
  const stmts = split(tokenize(autoClose(text).text)), byId = new Map(stmts.map((s) => [s.id, s]));
  // statement с именами — возможный «выброшенный» родитель: его хозяина (кто на него ссылается) тоже переразбираем, чтобы знать, рисуется ли он
  const parents = new Set(stmts.filter((s) => s.tokens.some((t) => typeof t.v === 'string' && names.has(t.v))).map((s) => s.id));
  // Родитель, на которого пока никто не ссылается (определён раньше root), недостижим: призраки его детей в конце root не нужны. Растущий хвост ссылкой не считается.
  stmts.forEach((st, si) => { for (const t of st.tokens) if (typeof t.v === 'string' && t.v !== st.id && parents.has(t.v) && !(si === stmts.length - 1 && t.start !== undefined && t.start === text.length - t.v.length)) used.add(t.v); });
  const exprs = new Map<string, ASTNode | undefined>();
  const expr = (id: string) => (exprs.has(id) || exprs.set(id, byId.has(id) ? parseExpression(byId.get(id)!.tokens) : undefined), exprs.get(id));
  // ссылка → {id настоящего ребёнка, имя призрака}; алиасы `x = y` ведут к y, самоссылка и не-вызов компонента призрака не дают
  const classify = (r: string, own: string): Pick<Entry, 'id' | 'ref' | 'any'> | null => {
    if (!open.has(r) && !sticky.includes(r)) return { id: r }; // обычная ссылка: не парсим её statement (бюджет); ponytail: алиас/не-элемент сюда не попадает
    const chain = [r];
    // Битый statement (`t9 =)`) lang-core разбирает в Null без токена null: содержимого нет, призрак держится (AC-4)
    const val = (n: string) => { const x = expr(n); return x?.k === 'Null' && !byId.get(n)!.tokens.some((t) => t.t === 12) ? undefined : x; };
    let ex = val(r);
    while (ex?.k === 'Ref' && chain.length < 8 && !chain.includes(ex.n)) { chain.push(ex.n); ex = val(ex.n); }
    if (chain.includes(own)) return null;
    if (ex && !isCall(ex)) return { any: true }; // тернарник/литерал по ссылке: ребёнок с другим componentId, запасной выбор нужен
    return { id: ex ? chain.at(-1) : undefined, ref: chain.some((n) => open.has(n) || sticky.includes(n)) ? r : undefined };
  };
  let lastFound: Entry[] = [];
  const plain = new Map<string, Entry[]>(); // слоты без призраков
  stmts.forEach((st, si) => {
    if (byId.get(st.id) !== st || !st.tokens.some((t) => typeof t.v === 'string' && (names.has(t.v) || parents.has(t.v)))) return;
    const top = expr(st.id)!, ids = new Map<ASTNode, string>(), found: Entry[] = [];
    let n = 0;
    walkAST(top, (node) => { // нумерация как в lang-core: preorder внутри statement
      if (node.k === 'Ref' && names.has(node.n)) refs.add(node.n); // ссылка вне слота-ребёнка (скаляр, Member): призрака нет
      if (isCall(node)) ids.set(node, node === top ? st.id : `${st.id}.${n++}`);
    });
    for (const [node, id] of ids) {
      const keys = Object.keys(schema.$defs?.[(node as Call).name]?.properties ?? {});
      (node as Call).args.forEach((a, i) => {
        // Carousel: слайды — вложенные массивы, каждый слайд — свой слот `slide<N>` (Carousel просит `slide<номер видимого>`)
        const groups: [string | undefined, ASTNode[]][] = (node as Call).name === 'Carousel' && a.k === 'Arr' ? a.els.map((s, j) => [`slide${j}`, s.k === 'Arr' ? s.els : []]) : [[keys[i], a.k === 'Arr' ? a.els : [a]]];
        for (const [key, els] of groups) for (const x of els) walkAST(x, (e) => { if (e.k === 'Ref' && e.n !== st.id && parents.has(e.n)) holders.set(e.n, `${/^(Modal|Carousel)$/.test((node as Call).name) ? '!' : ''}${id}:${key}`); }); // ponytail: один хозяин на имя (последний)
        for (const [key, els] of groups) {
          const entries: Entry[] = [];
          els.forEach((e, at) => {
            let c = e.k === 'Ref' ? classify(e.n, st.id) : isCall(e) ? { id: ids.get(e) } : /^(Str|Num|Bool|Null|Obj)$/.test(e.k) ? null : {};
            // Недописанный или выброшенный родитель в слоте Modal (`f = Form("f", bs, [f`): держит свой призрак на месте, иначе призрак ребёнка стоит в конце root и уезжает (AC-4)
            if (e.k === 'Ref' && c && !c.ref && (node as Call).name === 'Modal' && parents.has(e.n) && byId.get(e.n)!.tokens.some((t) => typeof t.v === 'string' && names.has(t.v))) c = { id: e.n, ref: e.n };
            // any: алиас или тернарник — ребёнок с другим componentId, берём следующий неиспользованный по порядку
            if (c) entries.push({ ...c, kind: 'block', at, any: c.any || e.k !== 'Comp' && (e.k !== 'Ref' || c.id !== undefined) });
          });
          if (key === undefined) continue;
          if (!entries.some((e) => e.ref)) { if (entries.some((e) => e.id?.includes('.'))) plain.set(`${id}:${key}`, entries); continue; } // слот без призраков нужен, если inline-ребёнок мог быть выброшен (см. childrenOf)
          const texty = els.some((e) => isCall(e) && NEIGH.test(e.name)) || /^(Buttons|TagBlock|Chips)$/.test((node as Call).name);
          for (const e of entries) if (e.ref) { e.kind = /chart|graph|plot/i.test(e.ref) ? 'chart' : texty || TEXTY.test(e.ref) ? 'line' : 'block'; found.push(e); }
          slots.set(`${id}:${key}`, [...(slots.get(`${id}:${key}`) ?? []), ...entries]);
        }
      });
    }
    if (si === stmts.length - 1) lastFound = found;
  });
  // Слот без призраков берём, только если среди детей есть inline-вызов с призраками в своих слотах: он мог быть выброшен lang-core
  const owners = new Set([...slots.keys()].map((k) => k.split(':')[0]));
  for (const [k, es] of plain) if (!slots.has(k) && es.some((e) => owners.has(e.id))) order.set(k, es);
  // Токен в конце текста внутри последнего statement (у `@Co` смещения нет); одинокая строка `intro` без `=` — начало нового statement, не ссылка.
  // ponytail: хвост = последняя ссылка с этим именем в последнем statement; upgrade — сравнивать смещение токена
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
  return { id, owner: `${ref}/~ghost`, primitive: 'Ghost', props: { kind }, style: { h: HEIGHT[kind], minW: 8 } }; // ponytail: в ряду без grow ширина 0, поэтому minW; upgrade — grow от родителя
};

/**
 * `Ctx.children`: настоящие дети и призраки в порядке исходного массива; ребёнок сопоставляется со слотом по componentId.
 * `plan` не задан — призраки выключены (strict).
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
    // Ссылка уже элемент (componentId без точки), но пока рисует пустоту (`x = Stack(`): призрак держится до первого узла (AC-4).
    return plan && !a.componentId?.includes('.') && !hasPrim(node) ? ghost(plan, a.componentId!, id, 'line') : { ...node, id };
  };
  for (const e of entries) {
    let a = e.id === undefined ? undefined : queue.get(e.id)?.shift();
    if (!a && e.any && !e.ref) a = arr.find((x) => !used.has(x) && !claimed.has(x.componentId!));
    if (a) { if (e.ref) plan?.live.add(e.ref); out.push(real(a, String(e.at))); }
    else if (plan && e.ref) out.push(ghost(plan, e.ref, String(e.at), e.kind));
    // Inline-вызов выброшен lang-core (нет обязательного пропса: `Form("f", b4, [])`, b4 ещё не определён): его призраки встают на его место, а не в конец root (AC-4: порядок ключей)
    else if (plan && e.id?.includes('.') && !e.any)
      for (const [, es] of [...plan.slots].filter(([k]) => k.startsWith(`${e.id}:`)).sort(([a], [b]) => +a.endsWith(':buttons') - +b.endsWith(':buttons'))) for (const g of es) if (g.ref && !plan.live.has(g.ref)) out.push(ghost(plan, g.ref, `${e.at}.${out.length}`, g.kind)); // ponytail: только прямые слоты выброшенного вызова, вложенные — в конец root
  }
  arr.forEach((a, i) => { if (!used.has(a)) out.push(real(a, String(entries.length + i))); }); // ponytail: не найденные в слотах (тернарники) — в конец
  return out;
}

/** План призраков для кадра; пусто unresolved и липких — переразбор не вызывается. Сбой — вариант «в» R-6. */
export function ghostPlan(text: string, unresolved: string[], sticky: Set<string>, schema: LibrarySpec['schema']): GhostPlan {
  const plan: GhostPlan = { slots: new Map(), lost: [], seen: new Set(), live: new Set(), holders: new Map(), order: new Map(), drawn: new Set(), rendered: new Set(), used: new Set() };
  if (!unresolved.length && !sticky.size) return plan;
  text = streamText(text);
  const tail = tailIdent(text), refs = new Set<string>();
  try {
    plan.slots = unresolvedSlots(text, unresolved, schema, true, [...sticky], refs, plan.holders, plan.used, plan.order);
    plan.lost = unresolved.filter((r) => !refs.has(r)); // имени нет ни в одном statement
  } catch {
    plan.lost = unresolved;
  }
  plan.lost = plan.lost.filter((r) => r !== tail);
  return plan;
}

/** Вариант «в»: имена, которые не нашлись или чей родитель не отрисован (lang-core выбросил), — Ghost block в конце root. */
export function finishPlan(plan: GhostPlan, root: El | null, sticky: ReadonlySet<string> = new Set()): VNode[] {
  const placed = new Set<string>([...plan.seen, ...plan.live]), present = new Set<string>();
  const todo: unknown[] = plan.slots.size ? [root] : []; // стек, не рекурсия: обход идёт по полному дереву, до среза глубины (AC-6)
  while (todo.length) {
    const v = todo.pop();
    if (Array.isArray(v)) for (const x of v) todo.push(x);
    else if (isElementNode(v)) { present.add(v.componentId!); for (const x of Object.values(v.props)) todo.push(x); }
  }
  // Родитель есть в дереве, но не читает детей через ctx.children (Tabs.items) — призрак ему не нужен; хозяин выброшенного родителя не рисуется
  // (неактивная вкладка, закрытая модалка) — тоже;
  // родитель — ссылка, у которой свой призрак (`form = Form(…)`), — дети живут под ним.
  // Хозяин выброшенного родителя виден, если его слот запрошен, либо хозяин сам нарисован (графики, Table, списки рисуют детей через elsOf).
  const shown = (h?: string) => { const k = h?.replace(/^!/, ''), o = k?.split(':')[0]; return !h || plan.drawn.has(k!) || (!h.startsWith('!') && (plan.rendered.has(o!) || o === root?.componentId)); };
  const slotRefs = [...plan.slots].filter(([k]) => { const p = k.split(':')[0]!; return !/:slide[1-9]\d*$/.test(k) && !present.has(p) && !plan.seen.has(p.split('.')[0]!) && (p.split('.')[0] === root?.componentId || plan.used.has(p.split('.')[0]!)) && shown(plan.holders.get(p.split('.')[0]!)); }).flatMap(([, es]) => es).filter((e) => e.ref).map((e) => e.ref!);
  // Призрак прошлого кадра, чей элемент уже в дереве, но не нарисован (хозяин в неактивной вкладке): держится в конце root, пока ссылка не отрисуется (AC-4, b49.86).
  const held = [...sticky].filter((n) => present.has(n) && !plan.rendered.has(n));
  return [...new Set([...plan.lost, ...slotRefs, ...held])].filter((n) => !placed.has(n)).map((n) => ghost(plan, n, '', 'block'));
}

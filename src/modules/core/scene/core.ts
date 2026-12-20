// Склейка: текст -> runtime -> components -> layout -> Scene; dispatch, фокус, ошибки после end().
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

// Исключение подписчика — ошибка хоста: не мешает остальным и не попадает в ошибки программы.
const safe = <A extends unknown[]>(cbs: Set<(...a: A) => void>, ...args: A) => {
  for (const cb of [...cbs]) {
    try { cb(...args); } catch (e) { console.error('[core] исключение в подписчике хоста', e); }
  }
};

const toHost = (e: ActionEvent): { action: string; args: unknown[]; event: ActionEvent } => ({
  ...(e.type === 'continue_conversation' ? { action: 'ToAssistant', args: [e.humanFriendlyMessage, e.params.context] }
  : e.type === 'open_url' ? { action: 'OpenUrl', args: [e.params.url] }
  : { action: e.type, args: [e.params] }),
  event: e,
});

export const createCore: CreateCore = (opts = {}) => {
  const ghosts = opts.ghosts === true; // CoreOptions.ghosts: по умолчанию false (диагностика)
  const baseLib = opts.library ?? spec;
  const baseComponents = registryFor(baseLib);
  // компоненты из .riv: бросает на невалидной спеке до любых изменений
  const build = (customs: CustomComponentSpec[]) => ({
    lib: customs.length ? extendLibrarySpec(baseLib, customs) : baseLib,
    comps: { ...baseComponents, ...Object.fromEntries(customs.map((c) => [c.name, customComponent(c)])) },
  });
  let customs = opts.customComponents ?? [];
  let { lib: library, comps: components } = build(customs);
  const changeCbs = new Set<() => void>();
  const hostCbs = new Set<(a: { action: string; args: unknown[]; event: ActionEvent }) => void>();
  const locals = new Map<string, unknown>();
  // ponytail: копии одного componentId под одним родителем нумеруются по порядку (как React без key): вставка/фильтр в @Each и тернарник на более раннюю ссылку сдвигают состояние; апгрейд — стабильный ключ копии
  const localSeen = new Map<string, number>(); // за кадр: сколько раз componentId встретился под этим экземпляром родителя
  let scope = ''; // рисуемый экземпляр: путь componentId от корня, у второй и далее копии под тем же родителем — #n
  // ключ поля (форма + name) по componentId и владелец ключа: в стриме name дописывается или приходит ссылкой, `$binding` — аргументом позже ввода (0et.20)
  const fieldKeys = new Map<string, { form?: string; name: string; bind?: string }>();
  const saved = new Map<string, { key: string; prior: unknown }>(); // componentId → привязка, куда перенос записал введённое, и что там было
  const wrote = new Map<string, string>(); // componentId → ключ, куда пользователь писал через поле (переносится только записанное им)
  let actionErrors: CoreError[] = [];
  let frameErrors: CoreError[] = []; // ошибки рендера текущего кадра: сбрасываются на каждой перерисовке, не копятся
  let skipping = false; // сбойный патч: чанки до done игнорируются
  let patchErrors: CoreError[] = []; // сбой разбора/слияния патча; живёт до начала следующего патча или reset
  let rt: Runtime;
  let text = '';
  let patch = '';
  let base = ''; // текст на начало патча
  let lastPart = ''; // уже слитая часть патча
  let armed = false; // после `=` в патче тело следующего statement ещё не началось
  let seen = 0; // число statements патча на прошлом разборе
  let applied = ''; // text после последнего merge патча
  let ended = false;
  let phase: 'idle' | 'streaming' | 'settled' = 'idle'; // StreamTelemetry без error (его выводит layout из errors) и stalled (часы у хоста)
  let patched = new Set<string>(); // statements, реально изменённые последним патчем: узлы сцены с таким префиксом ключа получают justPatched
  let known: Map<string, string> | undefined; // sigs(text) после последнего слияния патча; push и reset сбрасывают
  let ticks = 0; // число уведомлений changed: патч сообщает о смене фазы, только если текст его не вызвал
  let scan: ReturnType<typeof scanner>; // глубина накопленного текста (reset/push); глубже лимита парсер на тексте не вызывается
  let good = ''; // последний текст в пределах лимита: его и показываем, пока текст глубже
  let focused: string | null = null;
  let sticky = new Set<string>(); // имена призраков прошлого кадра: держатся, пока ссылка не отрисуется
  let kit: Kit = stubKit();
  let dirty = true;
  let busy = 0; // внутри dispatch: изменения копятся, подписчик получает одно уведомление в конце
  let moved = false; // перенос поля в этом кадре: другие читатели переменной уже вычислены — нужен ещё один кадр
  let drawing = false; // подписка runtime во время перерисовки не должна ни грязнить, ни звать onChange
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
    cache = null; // обработчики старой программы после reset недоступны
    focused = null;
    sticky = new Set();
  };

  // одно открытое меню Select: действие над любым узлом, кроме открытого Select и его пунктов, закрывает его (его же click-обработчиком); пункты идут в nodes сразу за своим Select
  const closeMenus = (target: string) => {
    const nodes = cache?.scene.nodes ?? [];
    nodes.forEach((n, i) => {
      if (n.primitive !== 'Select' || !n.props.open || n.key === target) return;
      for (let j = i + 1; nodes[j]?.primitive === 'MenuItem'; j++) if (nodes[j]!.key === target) return;
      cache?.handlers.get(n.key)?.click?.();
    });
  };

  // Телеметрия кадра (b49.23): зависимости компонентов от Query/Mutation и состояние запросов; нет Query/Mutation — нет props
  let tele: { deps: Map<string, Deps>; view: RendererView } | undefined;
  const MUT = { idle: 0, success: 1, error: 2, loading: 3 } as const; // несколько мутаций у кнопки: побеждает «громче»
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
    // у компонента без своего примитива (TextContent: обёртка + Text) props получают его собственные узлы; вложенные компоненты (owner) — нет
    const put = (n: VNode): VNode => n.props ? { ...n, props: { ...n.props, ...props } }
      : { ...n, children: n.children?.map((c) => (c.owner ? c : put(c))) };
    return Object.keys(props).length ? put(node) : node;
  };
  const draw = (c: El, ctx: Ctx) => withTelemetry(c, renderElement(c, ctx, components));

  // ключ «тронуто»: привязка, иначе форма + name, иначе сам компонент (поля без name и без привязки не делят ключ)
  const touchKey = (bind: string | undefined, form: string | undefined, name: string | undefined, id: string | undefined) =>
    `touched\0${bind ?? (name ? `${form}\0${name}` : `#${id}`)}`;
  let tail: string | undefined; // statement, который дописывается в этом кадре (Ctx.tail)
  const makeCtx = (view: RendererView, streaming: boolean, formName?: string, plan?: GhostPlan, submit?: () => void, bad?: { error?: string; touch(): void }[]): Ctx => {
    const ctx: Ctx = {
      report: (e) => { if (e.code !== 'max-depth' || !frameErrors.some((x) => x.code === e.code)) frameErrors.push(e); }, // глубина — одна запись на видимое дерево кадра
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
          // как Button в react-ui: форму проверяют только primary-кнопка и действие, отправляющее форму (ToAssistant, своё действие, мутация, пусто); @Reset/@Set/@OpenUrl идут всегда
          const steps = (plan as { steps?: { type: string; refType?: string; targets?: string[] }[] } | null)?.steps ?? []; // action null: модели так пишут кнопку без действия
          const bare = plan === null; // null — кнопка без действия (проверять); steps: [] — пустой план (@Reset без целей), react-ui его пропускает
          if (bad?.length && el.typeName === 'Button' && (el.props.variant ?? 'primary') === 'primary'
            && (bare || steps.some((x) => x.type === 'continue_conversation' || x.type === 'custom_action' || (x.type === 'run' && x.refType === 'mutation')))) return bad.forEach((b) => b.touch());
          for (const x of steps) if (x.type === 'reset') for (const t of x.targets ?? []) locals.delete(`touched\0${t}`); // сброшенное поле снова «не тронуто»
          // промис не ждём; отказ сохраняем как ошибку программы, хост не роняем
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
            // «тронуто» едет за полем, когда стрим дописал name или привязку (blur был раньше)
            const tw = touchKey(prev.bind, prev.form, prev.name, id), tc = touchKey(bind, formName, name, id);
            const partial = prev.bind ? bind !== undefined && !(prev.bind in (rt.parseResult()?.stateDeclarations ?? {})) : bind !== undefined || !prev.name; // ключ был неполным (не чужое поле после сдвига вставкой)
            if (partial && tw !== tc && locals.get(tw) === true && !locals.has(tc)) { locals.delete(tw); locals.set(tc, true); }
            const was = prev.bind ?? `${prev.form}\0${prev.name}`;
            const old = prev.bind ? view.store.get(prev.bind) : view.getFieldValue(prev.form, prev.name);
            const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
            // переносим одно: то, что пользователь записал через это поле, в трёх случаях стрима — name → name, name → привязка, обрывок привязки (`$ma`, не объявлен в программе) → привязка;
            // объявленная переменная не трогается, кроме привязки-префикса, куда перенос сам положил введённое (она временно занята и получает прежнее значение назад). ponytail: если пользователь ввёл текст ровно в кадр, когда привязка совпала с ДРУГОЙ объявленной переменной (`$m` при `$mail`), а переноса до этого не было, текст уйдёт в неё и останется там; апгрейд — признак закрытого токена в El
            const open = prev.bind ? bind !== undefined && (saved.get(id)?.key === prev.bind || !(prev.bind in (rt.parseResult()?.stateDeclarations ?? {}))) : bind !== undefined || empty(view.getFieldValue(formName, name));
            if (was !== cur && wrote.get(id) === was && !empty(old) && open) {
              // введённое важнее объявленного значения новой привязки
              const s0 = saved.get(id), back = prev.bind && s0?.key === prev.bind ? s0.prior : undefined;
              if (bind !== undefined) { saved.set(id, { key: bind, prior: view.store.get(bind) }); f.setValue(old); } else view.setFieldValue(formName, el.typeName.toLowerCase(), name, old);
              // ключ из стора не удалить (Store без delete): у привязки остаётся undefined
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
        if (!err && !rules.length) return { error: undefined, touch: () => {} }; // без rules touched не нужен
        // «тронуто» — по ключу поля (привязка или форма + name), как значение в ctx.field: вставка поля патчем не сдвигает его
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
  // подпись statement без пробелов: слово в слово = тот же набор токенов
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
      // фаза error — только ошибки генерации (разбор, валидация, патч); отказ инструмента и упавшее действие — не стрим
      const errs = ended ? [...rt.errors().filter((e) => !RUNTIME_CODES.has(e.code)), ...frameErrors, ...patchErrors, ...(scan.bad ? [scan] : [])] : [];
      const keys: string[] = [];
      for (const n of laid.scene.nodes) if (patched.has(/^[^/.#]*/.exec(n.key)![0])) { n.justPatched = true; keys.push(n.key); } // ключ = componentId[/…][#n]; componentId = statement или statement.n (inline)
      laid.scene.stream = { phase: phase === 'settled' && errs.length ? 'error' : phase, ...(keys.length ? { patchedKeys: keys } : {}) };
      cache = { ...laid, width: w, kit };
      dirty = false;
      if (focused !== null && !cache.scene.nodes.some((n) => n.key === focused)) focused = null; // узел пропал (патч, вкладка)
    } finally {
      drawing = false;
    }
    if (moved) { moved = false; dirty = true; return layout(w); }
    return cache.scene;
  };

  // SPEC §5.6. Всегда mergeStatements(base, часть патча), а не поверх уже слитого: итог не зависит от разбиения
  // на чанки. Границы statements даёт сам язык: mergeStatements('', патч) снимает ограду, split(tokenize()) режет
  // (скобки, строки, многострочный тернарный оператор). Сливаются все statements, кроме последнего: его граница
  // предварительная, пока не начался следующий (или не пришёл done), поэтому слияние отстаёт на один statement.
  // Push посреди патча дописывается в base; патч применяется к тексту на этот момент (ended не трогаем).
  // ponytail: разбор всего патча, O(патч), на непробельные чанки между `=` и началом тела statement (весь патч одним statement или `=` в одном чанке с телом — на каждом чанке); merge от base — когда завершённая часть изменилась. Инкрементальный разбор, если патчи станут большими
  // Глубина скобок вне строк и комментариев (`#`, `//`), отдельно внутри оград и вне них: lang-core берёт текст из оград, а если их нет или
  // они пусты — весь текст, поэтому отвергаем, если глубже лимита любая из двух частей. lang-core на глубине в тысячи уровней падает по стеку
  // (в mergeStatements и в парсере рантайма, где именно — зависит от прогрева JIT), поэтому слишком глубокий текст отвергаем сами,
  // детерминированно. ponytail: лимит 1000 скобок: глубже 200 уровней Fallback отдаёт сам Core (0et.15), самое раннее падение lang-core —
  // около 2100 скобок, 1000 вдвое ниже; точный счёт — только если падение сдвинется ниже.
  // ponytail: ограды — посимвольно, а lang-core — построчно (``` только в начале строки, код на строке открытия, хвост закрывающей строки и openui-js выброшены): ≥1000 несбалансированных закрывающих там, где lang-core их не видит, проводят глубокий текст мимо счётчика; считаются только скобки (тернарник и унарные ~3750, цепочки + и . ~7700, цепочки ссылок роняют lang-core и без скобок); апгрейд — построчное зеркало stripFences
  // Счёт инкрементальный: состояние живёт между чанками (push за O(чанк)), ограды ``` ловятся автоматом по символам.
  const scanner = () => {
    const part = () => ({ d: 0, q: '', esc: false, cm: false, sl: false });
    // all — весь текст без оград: ограда внутри многострочной строки не прячет программу; mode: 0 вне ограды, 1 строка языка после открывающей, 2 внутри
    return { out: part(), in: part(), all: part(), mode: 0 as 0 | 1 | 2, bt: 0, bad: false, n: 0, cut: 0 }; // n — разобрано символов, cut — позиция первой скобки сверх лимита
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
      // Завершённая часть растёт, когда у следующего statement появилось тело, то есть после его `=`: разбираем патч
      // на каждом непробельном чанке от `=` (или ограды) до чанка без `=`, на котором число statements выросло.
      // Взводит только непробельный чанк, поэтому `seen` на момент взвода всегда свежий.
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
    // mergeStatements отдаёт текст без завершающего "\n": следующий push склеился бы со строкой
    const next = (base === '' || base.endsWith('\n')) && !merged.endsWith('\n') ? merged + '\n' : merged;
    const was = text;
    text = applied = next;
    if (done) patch = '';
    if (next !== was) {
      rescan();
      // ponytail: изменённым считается statement с другим набором токенов; узлы чужого statement, читающего его значение (`data = [...]` под графиком), не помечаются; два разбора текста на слияние, апгрейд — id из mergeStatements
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
    // mergeStatements/split на очень глубоком патче (Stack×1999) падают по стеку: сбой — в errors(), буфер патча сброшен, остаётся сцена последнего удачного слияния
    applyPatch: (chunk, done) => {
      if (skipping) { skipping = !done; if (done) { phase = 'settled'; changed(); } return; } // остаток сбойного патча не применяем
      const t = ticks, stale = phase !== (done ? 'settled' : 'streaming') || (patch === '' && patched.size > 0);
      phase = done ? 'settled' : 'streaming';
      if (patch === '') { patchErrors = []; patched.clear(); } // новый патч начинает набор заново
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
          const scrims = (cache?.scene.nodes ?? []).filter((n) => n.primitive === 'Scrim'); // Escape закрывает верхний Scrim (Modal, лайтбокс)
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
      if (dirty) layout(width); // ошибка запроса попадает в runtime.errors() только после перерисовки
      return collect();
    },
    state: () => rt.state(),
    restoreState: (values) => { busy++; try { layout(width); rt.setState(values); } finally { busy--; } changed(); },
    // добавляет к набору (опции и прежние вызовы), одноимённая спека заменяется; runtime пересоздаётся со снимком store (текст, $state, ввод остаются), запросы Query запустятся заново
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

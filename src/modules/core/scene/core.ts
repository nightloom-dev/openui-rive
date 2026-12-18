// Склейка: текст -> runtime -> components -> layout -> Scene; dispatch, фокус, ошибки после end().
import { mergeStatements, resolveStateField, split, tokenize, type ActionEvent } from '@openuidev/lang-core';
import type { RendererView } from '@openuidev/lang-core/runtime';
import spec from '../../../../spec/openui-library.json';
import type { Core, CoreError, CreateCore, Kit, Scene } from '../../../contracts/index.js';
import { registryFor, renderElement } from '../components/index';
import { layoutScene, stubKit } from '../layout/index';
import { createRuntime, type LibrarySpec, type Runtime } from '../runtime/index';
import type { Ctx, El, Handlers } from '../types';
import { childrenOf, finishPlan, ghostPlan, type GhostPlan } from './ghosts';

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
  const library = (opts.library ?? spec) as LibrarySpec;
  const components = registryFor(library);
  const changeCbs = new Set<() => void>();
  const hostCbs = new Set<(a: { action: string; args: unknown[]; event: ActionEvent }) => void>();
  const locals = new Map<string, unknown>();
  let actionErrors: CoreError[] = [];
  let rt: Runtime;
  let text = '';
  let patch = '';
  let base = ''; // текст на начало патча
  let lastPart = ''; // уже слитая часть патча
  let armed = false; // после `=` в патче тело следующего statement ещё не началось
  let seen = 0; // число statements патча на прошлом разборе
  let applied = ''; // text после последнего merge патча
  let ended = false;
  let focused: string | null = null;
  let sticky = new Set<string>(); // имена призраков прошлого кадра: держатся, пока ссылка не отрисуется
  let kit: Kit = stubKit();
  let dirty = true;
  let busy = 0; // внутри dispatch: изменения копятся, подписчик получает одно уведомление в конце
  let drawing = false; // подписка runtime во время перерисовки не должна ни грязнить, ни звать onChange
  let width = 360;
  let cache: { scene: Scene; handlers: Map<string, Handlers>; width: number; kit: Kit } | null = null;

  const changed = () => {
    if (drawing) return;
    dirty = true;
    if (!busy) safe(changeCbs);
  };
  const start = (program: string) => {
    rt?.dispose();
    rt = createRuntime({ spec: library, tools: opts.tools, functions: opts.functions, onAction: (e) => safe(hostCbs, toHost(e)) });
    rt.subscribe(changed);
    text = program;
    patch = '';
    ended = false;
    actionErrors = [];
    locals.clear();
    cache = null; // обработчики старой программы после reset недоступны
    focused = null;
    sticky = new Set();
  };

  const makeCtx = (view: RendererView, streaming: boolean, formName?: string, plan?: GhostPlan, submit?: () => void): Ctx => {
    const ctx: Ctx = {
      streaming,
      formName,
      submit,
      children: (el, prop) => childrenOf(plan, el, prop, (c) => renderElement(c, ctx, components)),
      action: (el, prop, label) => {
        const plan = el.props[prop];
        if (plan === undefined) return undefined;
        return () => {
          // промис не ждём; отказ сохраняем как ошибку программы, хост не роняем
          (async () => view.triggerAction(label, formName, plan as never))().catch((e: unknown) => {
            actionErrors.push({ code: 'runtime-error', message: e instanceof Error ? e.message : String(e) });
            changed();
          });
        };
      },
      field: (el, name, valueProp = 'value') => {
        const f = resolveStateField(name, el.props[valueProp], view.store, view.evaluationContext,
          (n) => view.getFieldValue(formName, n), (n, v) => view.setFieldValue(formName, el.typeName.toLowerCase(), n, v));
        return { get value() { return f.value; }, set: f.setValue };
      },
      local: <T,>(el: El, name: string, initial: T) => {
        const key = `${el.componentId}:${name}`;
        return [(locals.has(key) ? locals.get(key) : initial) as T, (v: T) => { locals.set(key, v); changed(); }];
      },
      within: (name, go) => makeCtx(view, streaming, name, plan, go),
    };
    return ctx;
  };

  const layout = (w: number): Scene => {
    width = w;
    if (cache && !dirty && cache.width === w && cache.kit === kit) return cache.scene;
    drawing = true;
    try {
      const { root, view } = rt.draw(text, !ended);
      const plan = opts.ghosts !== false && !ended ? ghostPlan(text, rt.parseResult()?.meta.unresolved ?? [], sticky, library.schema) : undefined;
      const top = root && renderElement(root, makeCtx(view, !ended, undefined, plan), components);
      const extra = plan ? finishPlan(plan, root) : [];
      sticky = plan?.seen ?? new Set();
      const vnode = top && extra.length ? { ...top, children: [...(top.children ?? []), ...extra] } : top;
      cache = { ...layoutScene(vnode, w, kit), width: w, kit };
      dirty = false;
      if (focused !== null && !cache.scene.nodes.some((n) => n.key === focused)) focused = null; // узел пропал (патч, вкладка)
    } finally {
      drawing = false;
    }
    return cache.scene;
  };

  start('');
  return {
    push: (chunk) => { text += chunk; changed(); },
    end: () => { ended = true; changed(); },
    reset: (program = '') => { start(program); ended = true; changed(); },
    // SPEC §5.6. Всегда mergeStatements(base, часть патча), а не поверх уже слитого: итог не зависит от разбиения
    // на чанки. Границы statements даёт сам язык: mergeStatements('', патч) снимает ограду, split(tokenize()) режет
    // (скобки, строки, многострочный тернарный оператор). Сливаются все statements, кроме последнего: его граница
    // предварительная, пока не начался следующий (или не пришёл done), поэтому слияние отстаёт на один statement.
    // Push посреди патча дописывается в base; патч применяется к тексту на этот момент (ended не трогаем).
    // ponytail: разбор всего патча, O(патч), на непробельные чанки между `=` и началом тела statement (весь патч одним statement или `=` в одном чанке с телом — на каждом чанке); merge от base — когда завершённая часть изменилась. Инкрементальный разбор, если патчи станут большими
    applyPatch: (chunk, done) => {
      if (patch === '') { base = applied = text; lastPart = ''; armed = false; seen = 0; }
      else if (text !== applied) { base += text.slice(applied.length); applied = text; }
      patch += chunk;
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
      if (done || next !== was) changed();
    },
    setKit: (k) => { kit = k; changed(); },
    layout,
    dispatch: (e) => {
      busy++;
      try {
        if (e.type === 'focus') { if (cache?.scene.nodes.some((n) => n.key === e.key)) focused = e.key; }
        else if (e.type === 'blur') focused = focused === e.key ? null : focused;
        else {
          const h = cache?.handlers.get(e.key);
          if (e.type === 'click') h?.click?.();
          else if (e.type === 'input') h?.input?.(e.value, e.caret);
          else if (e.type === 'change') h?.change?.(e.value);
          else if (e.type === 'submit') h?.submit?.();
        }
      } finally { busy--; changed(); }
    },
    onChange: (cb) => { changeCbs.add(cb); return () => void changeCbs.delete(cb); },
    onHostAction: (cb) => { hostCbs.add(cb); return () => void hostCbs.delete(cb); },
    focusedKey: () => focused,
    errors: () => {
      if (!ended) return [];
      if (dirty) layout(width); // ошибка запроса попадает в runtime.errors() только после перерисовки
      return [...rt.errors(), ...actionErrors];
    },
    state: () => rt.state(),
  } satisfies Core;
};

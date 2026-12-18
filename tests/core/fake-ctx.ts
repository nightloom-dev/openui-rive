import { registry, renderElement } from '../../src/modules/core/components/index';
import type { ComponentFn, Ctx, El, Field } from '../../src/modules/core/types';

const isEl = (x: unknown): x is El => typeof x === 'object' && x !== null && typeof (x as El).typeName === 'string';

/** Fake Ctx for component tests: action records calls, field/local use Map stores. */
export function fakeCtx(opts: { streaming?: boolean; ghosts?: boolean; formName?: string; components?: Record<string, ComponentFn> } = {}) {
  const components = opts.components ?? registry;
  const calls: { prop: string; label: string; el: El; formName?: string }[] = [];
  const fields = new Map<string, unknown>();
  const locals = new Map<string, unknown>();
  const make = (formName?: string, submit?: () => void): Ctx => {
    const ctx: Ctx = {
      streaming: opts.streaming ?? false,
      ghosts: opts.ghosts ?? true,
      formName,
      submit,
      // single element in a prop (e.g. FormControl.input) is also treated as a child
      children: (el, prop) => {
        const v = el.props[prop];
        return (Array.isArray(v) ? v : [v]).filter(isEl).map((c, i) => ({ ...renderElement(c, ctx, components), id: String(i) }));
      },
      action: (el, prop, label) => (el.props[prop] === undefined ? undefined : () => void calls.push({ prop, label, el, formName })),
      field: (el, name, valueProp = 'value'): Field => {
        const key = `${formName ?? ''}/${name}`;
        return { get value() { return fields.has(key) ? fields.get(key) : el.props[valueProp]; }, set: (v) => void fields.set(key, v) };
      },
      local: (el, name, initial) => {
        const key = `${el.componentId ?? ''}/${name}`;
        return [(locals.has(key) ? locals.get(key) : initial) as never, (v) => void locals.set(key, v)];
      },
      within: (name, go) => make(name, go),
    };
    return ctx;
  };
  return { ctx: make(opts.formName), calls, fields, locals };
}

export const el = (typeName: string, props: Record<string, unknown> = {}, componentId = typeName.toLowerCase()): El =>
  ({ typeName, props, componentId });

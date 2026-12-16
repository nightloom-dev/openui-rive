import { registry, renderElement } from '../../src/modules/core/components/index';
import type { ComponentFn, Ctx, El, Field } from '../../src/modules/core/types';

const isEl = (x: unknown): x is El => typeof x === 'object' && x !== null && typeof (x as El).typeName === 'string';

/** Поддельный Ctx для тестов компонентов: action пишет вызовы, field/local — Map-хранилища. */
export function fakeCtx(opts: { streaming?: boolean; formName?: string; components?: Record<string, ComponentFn> } = {}) {
  const components = opts.components ?? registry;
  const calls: { prop: string; label: string; el: El }[] = [];
  const fields = new Map<string, unknown>();
  const locals = new Map<string, unknown>();
  const make = (formName?: string): Ctx => {
    const ctx: Ctx = {
      streaming: opts.streaming ?? false,
      formName,
      // одиночный элемент в пропсе (FormControl.input) тоже ребёнок
      children: (el, prop) => {
        const v = el.props[prop];
        return (Array.isArray(v) ? v : [v]).filter(isEl).map((c, i) => ({ ...renderElement(c, ctx, components), id: String(i) }));
      },
      action: (el, prop, label) => (el.props[prop] === undefined ? undefined : () => void calls.push({ prop, label, el })),
      field: (el, name, valueProp = 'value'): Field => {
        const key = `${formName ?? ''}/${name}`;
        return { get value() { return fields.has(key) ? fields.get(key) : el.props[valueProp]; }, set: (v) => void fields.set(key, v) };
      },
      local: (el, name, initial) => {
        const key = `${el.componentId ?? ''}/${name}`;
        return [(locals.has(key) ? locals.get(key) : initial) as never, (v) => void locals.set(key, v)];
      },
      within: (name) => make(name),
    };
    return ctx;
  };
  return { ctx: make(opts.formName), calls, fields, locals };
}

export const el = (typeName: string, props: Record<string, unknown> = {}, componentId = typeName.toLowerCase()): El =>
  ({ typeName, props, componentId });

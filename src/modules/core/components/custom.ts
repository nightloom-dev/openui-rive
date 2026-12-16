// Custom `.riv` component wrapper: emits a `Custom` node, wires bindable props via `ctx.field`, and dispatches actions like `Button.action`.
import type { CustomComponentSpec } from '../../../contracts/index';
import { actionNames } from '../runtime/library';
import { isReactiveAssign } from '@openuidev/lang-core';
import type { ComponentFn, Props, VNode } from '../types';
import { str } from './render';

/** Checks whether a runtime value satisfies a custom component property's declared type (used to validate `vmChange`). */
export const fits = (p: CustomComponentSpec['props'][number], v: unknown): v is string | number | boolean =>
  p.type === 'number' ? typeof v === 'number' && Number.isFinite(v)
  : p.type === 'boolean' ? typeof v === 'boolean'
  : p.type === 'enum' ? typeof v === 'string' && !!p.enumValues?.includes(v)
  : p.type === 'string' || p.type === 'image' ? typeof v === 'string' : false;

const MAX_STR = 10_000; // vmChange strings flow into $state and subsequent prompts; drop oversized values

export const customComponent = (c: CustomComponentSpec): ComponentFn => (el, ctx) => {
  const props: Props = {};
  const fields = new Map<string, { value: unknown; set(v: unknown): void }>();
  for (const p of c.props) {
    if (p.type === 'trigger') continue;
    let f: { value: unknown; set(v: unknown): void } | undefined;
    if (p.bindable) {
      // `$binding` maps to `$state`; literals use node-local state (a shared form field by prop name would link siblings and leak into formState)
      if (isReactiveAssign(el.props[p.name])) f = ctx.field(el, `${el.componentId}:${p.name}`, p.name);
      else {
        const [value, set] = ctx.local<unknown>(el, p.name, undefined);
        f = { value, set };
      }
      fields.set(p.name, f);
    }
    // Literals in bindable slots are valid too; incomplete streaming enum values (e.g. "seco") fall back to defaultValue.
    const v = [f?.value, el.props[p.name], p.defaultValue].find((x) => fits(p, x));
    if (v !== undefined) props[p.name] = v as string | number | boolean;
  }
  const actions = new Set(actionNames(c));
  const label = str(el.props.label);
  const h = c.defaultHeight, ar = c.aspectRatio;
  // Outer wrapper controls width (capped at defaultHeight × aspectRatio without exceeding parent, shrinking in rows); inner preserves aspect ratio.
  const inner: VNode = {
    id: '', primitive: 'Custom', props, label,
    custom: { component: c.name, artboard: c.artboard, ...(ar !== undefined && { aspectRatio: ar }) },
    style: ar ? { w: '100%', aspect: ar } : { w: '100%', h: `${h ?? 160}px` },
    on: {
      vmChange: (prop, value) => {
        const p = c.props.find((x) => x.name === prop);
        const f = fields.get(prop);
        if (p && f && fits(p, value) && !(typeof value === 'string' && value.length > MAX_STR)) f.set(value);
      },
      // Event payloads are not forwarded to action args yet.
      vmEvent: (event) => { if (actions.has(event)) ctx.action(el, event, event)?.(); },
    },
  };
  // Yoga shrinks row children from flex-basis before maxW: place maxW on the nested wrapper so the row only sees outer (w: 100%, shrink).
  const capped: VNode = ar && h ? { id: '', style: { w: '100%', maxW: `${h * ar}px` }, children: [inner] } : inner;
  return { id: '', style: { w: '100%', minW: 8, shrink: 100, self: 'start' }, children: [capped] };
};

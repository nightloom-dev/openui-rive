// Компонент из .riv (ADR-0013): узел `Custom`, bindable-свойства через ctx.field, действия — как Button.action.
import type { CustomComponentSpec } from '../../../contracts/index';
import { actionNames } from '../runtime/library';
import { isReactiveAssign } from '@openuidev/lang-core';
import type { ComponentFn, Props, VNode } from '../types';
import { str } from './render';

/** Значение подходит свойству по спеке (vmChange принимает только такие). */
export const fits = (p: CustomComponentSpec['props'][number], v: unknown): v is string | number | boolean =>
  p.type === 'number' ? typeof v === 'number' && Number.isFinite(v)
  : p.type === 'boolean' ? typeof v === 'boolean'
  : p.type === 'enum' ? typeof v === 'string' && !!p.enumValues?.includes(v)
  : p.type === 'string' || p.type === 'image' ? typeof v === 'string' : false;

const MAX_STR = 10_000; // строка из vmChange уходит в $state и в промпт следующего хода: длиннее — игнорируем

export const customComponent = (c: CustomComponentSpec): ComponentFn => (el, ctx) => {
  const props: Props = {};
  const fields = new Map<string, { value: unknown; set(v: unknown): void }>();
  for (const p of c.props) {
    if (p.type === 'trigger') continue;
    let f: { value: unknown; set(v: unknown): void } | undefined;
    if (p.bindable) {
      // $binding — поле в $state; литерал — локальное состояние узла (общее поле формы по имени свойства связало бы соседей и утекло в formState)
      if (isReactiveAssign(el.props[p.name])) f = ctx.field(el, `${el.componentId}:${p.name}`, p.name);
      else {
        const [value, set] = ctx.local<unknown>(el, p.name, undefined);
        f = { value, set };
      }
      fields.set(p.name, f);
    }
    // литерал вместо $переменной в bindable-слоте тоже годится; недописанное значение стрима (enum «seco») — defaultValue
    const v = [f?.value, el.props[p.name], p.defaultValue].find((x) => fits(p, x));
    if (v !== undefined) props[p.name] = v as string | number | boolean;
  }
  const actions = new Set(actionNames(c));
  const label = str(el.props.label);
  const h = c.defaultHeight, ar = c.aspectRatio;
  // внешний узел задаёт ширину (с defaultHeight — высота × aspect, но не шире родителя и сжимается в ряду; Yoga считает aspect до maxW, поэтому на одном узле пропорция бы поплыла), внутренний держит пропорцию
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
      // ponytail: payload события не передаётся в действие; апгрейд — аргументы действия из payload
      vmEvent: (event) => { if (actions.has(event)) ctx.action(el, event, event)?.(); },
    },
  };
  // Yoga сжимает в ряду от базы до maxW, а не от зажатого размера: maxW — на вложенном узле, ряд видит только внешний (w 100%, shrink)
  const capped: VNode = ar && h ? { id: '', style: { w: '100%', maxW: `${h * ar}px` }, children: [inner] } : inner;
  return { id: '', style: { w: '100%', minW: 8, shrink: 100, self: 'start' }, children: [capped] };
};

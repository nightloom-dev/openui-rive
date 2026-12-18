import type { ComponentFn } from '../types';
import { look, str } from './render';

const VARIANT: Record<string, string> = { primary: 'primary', secondary: 'secondary', tertiary: 'tertiary' };

export const Button: ComponentFn = (el, ctx) => {
  const label = str(el.props.label);
  const variant = el.props.type === 'destructive' ? 'danger' : (look(VARIANT, el.props.variant) ?? 'primary');
  const click = ctx.action(el, 'action', label);
  // ponytail: size игнорируется, пока кит не различает размеры кнопок
  return {
    id: '', primitive: 'Button', props: { label, variant }, role: 'button', label,
    text: { style: 'Button', text: label }, style: { pad: [1, 2] },
    ...(click && { on: { click } }),
  };
};

export const Buttons: ComponentFn = (el, ctx) => ({
  id: '',
  // ponytail: align start — обход bug openui_rive-0et.23 (двойная высота от float32), убрать после его посадки
  style: el.props.direction === 'column' ? { dir: 'column', gap: 1 } : { dir: 'row', gap: 1, wrap: true, align: 'start' },
  children: ctx.children(el, 'buttons'),
});

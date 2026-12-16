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
  style: { dir: el.props.direction === 'column' ? 'column' : 'row', gap: 1 },
  children: ctx.children(el, 'buttons'),
});

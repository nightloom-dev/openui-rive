import type { ComponentFn, El } from '../types';
import { Button as MainButton } from './buttons';
import { Tag as MainTag } from './content';
import { Col, Table } from './data';
import { Input, Select, SelectItem } from './forms';
import { Card as MainCard, Stack } from './layout';
import { column, FORM, firstClick, look, str, textLeaf } from './render';

// Библиотека фикстур называет пропсы так же, как openuiLibrary (lang-core раскладывает позиционные аргументы по именам из library.json),
// поэтому Stack, Input, Select, SelectItem, Table, Col — существующие компоненты как есть; обёртки только там, где имена или смысл разные.
const withProps = (el: El, props: Record<string, unknown>): El => ({ ...el, props });
const STYLE: Record<string, string> = { body: 'body', heading: 'h2' };
const TAG: Record<string, string> = { gray: 'neutral', green: 'success', red: 'error' };

const Card: ComponentFn = (el, ctx) => {
  const node = MainCard(el, ctx);
  const title = typeof el.props.title === 'string' ? [textLeaf('title', 'h3', el.props.title)] : [];
  return { ...node, children: [...title, ...(node.children ?? [])] };
};

const Text: ComponentFn = (el) => textLeaf('', look(STYLE, el.props.variant) ?? 'body', str(el.props.text));

const Tag: ComponentFn = (el, ctx) => MainTag(withProps(el, { text: el.props.text, variant: look(TAG, el.props.color) }), ctx);

const Metric: ComponentFn = (el) => {
  const n = Number(el.props.value);
  const value = Number.isFinite(n) && el.props.value !== '' && el.props.value !== null ? n : 0;
  // ponytail: decimals — число знаков после точки в записи числа (до 4), экспонента → 0
  const decimals = /e/.test(String(value)) ? 0 : Math.min(4, (String(value).split('.')[1] ?? '').length);
  return column('', [
    textLeaf('label', 'label', str(el.props.label)),
    { id: 'value', primitive: 'Number', props: { value, prefix: '', suffix: '', decimals }, text: { style: 'Number', text: value.toFixed(decimals) } },
  ], 0.5);
};

// share — действие по клику, когда action нет (фикстура actions/009: кнопка Share). ponytail: оба заданы → побеждает action
const Button: ComponentFn = (el, ctx) =>
  MainButton(withProps(el, { ...el.props, action: el.props.action ?? el.props.share }), ctx);

const Form: ComponentFn = (el, ctx) => {
  const kids = ctx.within(str(el.props.name), () => go?.()).children(el, 'children');
  const go = firstClick(kids);
  return { ...column('', kids, 2), [FORM]: true };
};

export const fixtureRegistry: Record<string, ComponentFn> = {
  Stack, Card, Text, Tag, Metric, Button, Form, Input, Select, SelectItem, Table, Col,
};

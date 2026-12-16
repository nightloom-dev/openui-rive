import type { ComponentFn, El } from '../types';
import { Button as MainButton } from './buttons';
import { Tag as MainTag } from './content';
import { Col, Table } from './data';
import { Input, Select, SelectItem } from './forms';
import { Card as MainCard, Stack } from './layout';
import { column, FORM, firstClick, look, str, textLeaf } from './render';

// The fixture library uses the same prop names as openuiLibrary (lang-core maps positional args via library.json),
// so Stack, Input, Select, SelectItem, Table, and Col reuse the main components directly; only mismatched props are wrapped.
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
  // Derive decimal precision from the number literal (capped at 4; scientific notation uses 0).
  const decimals = /e/.test(String(value)) ? 0 : Math.min(4, (String(value).split('.')[1] ?? '').length);
  return column('', [
    textLeaf('label', 'label', str(el.props.label)),
    { id: 'value', primitive: 'Number', props: { value, prefix: '', suffix: '', decimals }, text: { style: 'Number', text: value.toFixed(decimals) } },
  ], 0.5);
};

// `share` acts as fallback click action when `action` is unset (`action` wins if both are present).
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

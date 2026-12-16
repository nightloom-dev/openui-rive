import type { ComponentFn, Ctx, El, VNode } from '../types';
import { Button, Buttons } from './buttons';
import { BarChart, Col, Series, TabItem, Table, Tabs } from './data';
import { Card, CardHeader, Stack } from './layout';
import { renderElement as render } from './render';
import { MarkDownRenderer, TextContent } from './text';

/** Компоненты по typeName. Остальные дают Fallback, пока их не добавили задачи формы/данных. */
export const registry: Record<string, ComponentFn> = {
  Stack, Card, CardHeader, TextContent, MarkDownRenderer, Button, Buttons,
  Tabs, TabItem, Table, Col, BarChart, Series,
};

export const renderElement = (el: El, ctx: Ctx, components: Record<string, ComponentFn> = registry): VNode =>
  render(el, ctx, components);

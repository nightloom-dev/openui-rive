import type { ComponentFn, Ctx, El, VNode } from '../types';
import { Button, Buttons } from './buttons';
import { BarChart, Col, Series, TabItem, Table, Tabs } from './data';
import { Form, FormControl, Input, Select, SelectItem } from './forms';
import { Card, CardHeader, Stack } from './layout';
import { renderElement as render } from './render';
import { MarkDownRenderer, TextContent } from './text';

/** Компоненты openuiLibrary по typeName. Компонент из спеки, которого здесь нет, рисуется как Fallback. */
export const registry: Record<string, ComponentFn> = {
  Stack, Card, CardHeader, TextContent, MarkDownRenderer, Button, Buttons,
  Tabs, TabItem, Table, Col, BarChart, Series,
  Form, FormControl,
  Input,
  Select, SelectItem,
};

export const renderElement = (el: El, ctx: Ctx, components: Record<string, ComponentFn> = registry): VNode =>
  render(el, ctx, components);

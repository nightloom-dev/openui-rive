import type { ComponentFn, Ctx, El, VNode } from '../types';
import { Button, Buttons } from './buttons';
import { cards } from './cards';
import { charts } from './charts';
import { content } from './content';
import { BarChart, Col, Series, TabItem, Table, Tabs } from './data';
import { Form, FormControl, Input, Select, SelectItem } from './forms';
import { fixtureRegistry } from './fixtures';
import { forms2 } from './forms2';
import { Card, CardHeader, Stack } from './layout';
import { layout3 } from './layout3';
import { renderElement as render } from './render';
import { MarkDownRenderer, TextContent } from './text';

/** openuiLibrary components keyed by typeName. Any spec component missing here renders as Fallback. */
export const registry: Record<string, ComponentFn> = {
  Stack, Card, CardHeader, TextContent, MarkDownRenderer, Button, Buttons,
  Tabs, TabItem, Table, Col, BarChart, Series,
  Form, FormControl,
  Input,
  Select, SelectItem,
  // Additional component groups: form controls, charts, content, layout, and cards.
  ...forms2, ...charts, ...content, ...layout3, ...cards,
};

export const renderElement = (el: El, ctx: Ctx, components: Record<string, ComponentFn> = registry): VNode =>
  render(el, ctx, components);

export { fixtureRegistry };
/** Selects component registry for a library spec: fixture specs use `id: "fixtures"`, openuiLibrary has no id. */
export const registryFor = (spec: object): Record<string, ComponentFn> => ((spec as { id?: string }).id === 'fixtures' ? fixtureRegistry : registry);

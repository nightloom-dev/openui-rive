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

/** Компоненты openuiLibrary по typeName. Компонент из спеки, которого здесь нет, рисуется как Fallback. */
export const registry: Record<string, ComponentFn> = {
  Stack, Card, CardHeader, TextContent, MarkDownRenderer, Button, Buttons,
  Tabs, TabItem, Table, Col, BarChart, Series,
  Form, FormControl,
  Input,
  Select, SelectItem,
  // Группы T2/T3: каждая задача заполняет свой файл, этот список не меняется (нет конфликтов слияния).
  ...forms2, ...charts, ...content, ...layout3, ...cards,
};

export const renderElement = (el: El, ctx: Ctx, components: Record<string, ComponentFn> = registry): VNode =>
  render(el, ctx, components);

export { fixtureRegistry };
/** Реестр по спеке библиотеки: у фикстур `id: "fixtures"`, у openuiLibrary id нет. */
export const registryFor = (spec: object): Record<string, ComponentFn> => ((spec as { id?: string }).id === 'fixtures' ? fixtureRegistry : registry);

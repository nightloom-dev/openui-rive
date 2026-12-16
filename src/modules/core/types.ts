// Внутренний контракт модуля core: компоненты → VNode → раскладка → Scene (docs/modules/core.md).
import type { Primitive, Role } from '../../contracts/index';

export type Props = Record<string, string | number | boolean>;

/** Длина: число — в единицах `KitTokens.space` (тема меняет геометрию); `'50%'` — доля родителя; `'1px'` — пиксели. */
export type Len = number | `${number}%` | `${number}px`;

/** Подмножество flexbox, которое раскладка переводит в Yoga. */
export interface VStyle {
  dir?: 'row' | 'column';                              // по умолчанию column
  wrap?: boolean;
  gap?: Len;
  pad?: Len | [vertical: Len, horizontal: Len];
  w?: Len; h?: Len; minW?: Len; minH?: Len; maxW?: Len;
  grow?: number; shrink?: number;
  align?: 'start' | 'center' | 'end' | 'stretch';      // поперёк оси
  justify?: 'start' | 'center' | 'end' | 'between';    // вдоль оси
  self?: 'start' | 'center' | 'end' | 'stretch';
  /** Вне потока: `true` — заполнить родителя, объект — отступы от его краёв. */
  absolute?: boolean | { top?: Len; left?: Len; right?: Len; bottom?: Len };
  aspect?: number;
}

export interface Handlers {
  click?(): void;
  input?(value: string, caret: number): void;
  change?(value: number | boolean | string): void;
}

export interface VNode {
  /** Сегмент ключа внутри компонента, уникален среди соседей; у корня компонента — ''. */
  id: string;
  /** Нет — контейнер раскладки, в сцену не попадает. */
  primitive?: Primitive;
  props?: Props;
  style?: VStyle;
  /** Лист с текстом: размер даёт `Kit.measure(style, text, maxWidth)`. */
  text?: { style: string; text: string };
  role?: Role;
  label?: string;
  /** Обрезать потомков по своему rect (скролл-контейнер, модалка). */
  clip?: boolean;
  on?: Handlers;
  children?: VNode[];
  /**
   * Начало нового префикса ключа — `componentId` элемента, отрисовавшего узел. Ставит рендер элементов,
   * компоненты его не трогают. Ключ узла сцены: `owner` у корня компонента, `owner/id/id…` у потомков.
   */
  owner?: string;
}

// Внутренний контракт модуля core: компоненты → VNode → раскладка → Scene (docs/modules/core.md).
import type { ChartPayload, CoreError, Primitive, Role } from '../../contracts/index';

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
  input?(value: string, caret: number, selectionEnd?: number): void;
  change?(value: number | boolean | string): void;
  /** Enter в однострочном поле формы. */
  submit?(): void;
  /** Узел `Custom`: State Machine изменила свойство VM / сработал Rive Event (ADR-0013). */
  vmChange?(prop: string, value: unknown): void;
  vmEvent?(event: string, payload?: Record<string, unknown>): void;
  /** HostEvent `blur`: поле «тронуто». */
  blur?(): void;
}

export interface VNode {
  /** Сегмент ключа внутри компонента, уникален среди соседей; у корня компонента — ''. */
  id: string;
  /** Нет — контейнер раскладки, в сцену не попадает. */
  primitive?: Primitive;
  props?: Props;
  style?: VStyle;
  /** Лист с текстом: размер даёт `Kit.measure(style, text, maxWidth)`. У узла с детьми игнорируется. */
  text?: { style: string; text: string };
  role?: Role;
  label?: string;
  /** Узел `Custom`: компонент из .riv. */
  custom?: { component: string; artboard: string; aspectRatio?: number };
  /** Узел `Chart`: данные графика. */
  chart?: ChartPayload;
  /** Обрезать потомков по своему rect (скролл-контейнер, модалка). */
  clip?: boolean;
  /** Обработчики событий; работают только у узла с `primitive` (ключ события — ключ узла сцены). */
  on?: Handlers;
  /** Ошибка rules поля (только у «тронутого»): FormControl рисует её строкой под полем; в сцену не попадает. */
  error?: string;
  children?: VNode[];
  /** Абзац с inline-разметкой: сегменты-листья Text (id, props, text, role, label, on); раскладка переносит по словам через сегменты и даёт каждой части узел сцены `ключ`, `ключ.1`… Без primitive и children. */
  flow?: VNode[];
  /**
   * Отрезок между точками в долях content-box родителя (rect минус padding, 0..1), вне потока: раскладка считает rect (длина × `style.h`)
   * с центром в середине отрезка и `rotate`. Для Segment.
   */
  line?: [x1: number, y1: number, x2: number, y2: number];
  /** Центр узла в долях content-box родителя (0..1), вне потока; размер — `style.w`/`style.h`, у подписи с `text` — из measure. Для Dot и подписей графика. */
  at?: [x: number, y: number];
  /** Поверх всей сцены: позиция от корня, а не от родителя, z выше остальных, clip предков не действует. Для Modal. `'anchor'` — под rect родителя (x, y + h), шириной с родителя, в пределах сцены, выше Modal. Для Select. */
  overlay?: boolean | 'anchor';
  /**
   * Начало нового префикса ключа — `componentId` элемента, отрисовавшего узел. Ставит рендер элементов,
   * компоненты его не трогают. Ключ узла сцены: `owner` у корня компонента, `owner/id/id…` у потомков.
   */
  owner?: string;
}

/** Элемент OpenUI после вычисления рантаймом (`ElementNode` lang-core) — то, что читают компоненты. */
export interface El {
  typeName: string;
  props: Record<string, unknown>;
  /** Id вызова компонента: имя statement или `имя.n` для inline-вызова. Префикс ключей сцены. */
  componentId?: string;
  statementId?: string;
  partial?: boolean;
}

/** Поле ввода: `$binding` или поле формы. */
export interface Field { value: unknown; set(value: unknown): void }

/** Всё, что компонент получает от Core. Компонент — чистая функция; состояние и побочные эффекты — здесь. */
export interface Ctx {
  /** Идёт стрим. */
  readonly streaming: boolean;
  /** Режим призраков из CoreOptions.ghosts. */
  readonly ghosts: boolean;
  /** В стриме: имя statement, который ещё дописывается (последняя строка текста без перевода строки). */
  readonly tail?: string;
  /** Имя формы-предка (ставит `Form` через `within`). */
  readonly formName?: string;
  /**
   * Значение пропса → VNode-ы: вложенные элементы рисуются своими компонентами, прочее пропускается.
   * Неразрешённая ссылка даёт `Ghost` на своём месте, если призраки включены.
   */
  children(el: El, prop: string): VNode[];
  /** Обработчик клика для пропса-действия (`Button.action`); `undefined` — действия нет. */
  action(el: El, prop: string, label: string): (() => void) | undefined;
  /** Клик ссылки Markdown: хост получает `OpenUrl` с этим URL (как у `@OpenUrl`). */
  openUrl?(url: string): () => void;
  /** Поле ввода `name`: значение из `$binding` в пропсе `valueProp` (по умолчанию `value`) или из формы. */
  field(el: El, name: string, valueProp?: string): Field;
  /** UI-состояние компонента (активная вкладка, открыт ли Select, каретка): живёт в Core по `componentId`. */
  local<T>(el: El, name: string, initial: T): [value: T, set: (value: T) => void];
  /** Отправка формы-предка; ставит `Form` через `within`, вне формы не определена. */
  readonly submit?: () => void;
  /** Ошибка рендера текущего кадра (исключение компонента, превышение глубины); Core покажет её в `errors()` после end(). */
  report?(e: CoreError): void;
  /** rules поля (правила lang-core): `error` — текст, пока поле «тронуто» (ctx.local, не $state); `touch` — тронуть. Невалидное поле формы блокирует отправку. */
  check?(el: El, value: unknown): { error?: string; touch(): void };
  /** Контекст для потомков формы. */
  within(formName: string, submit?: () => void): Ctx;
}

/** Компонент библиотеки: элемент → дерево примитивов. Корню ставит `id: ''`; `owner` проставит рендер. */
export type ComponentFn = (el: El, ctx: Ctx) => VNode;

// Контракт Core ↔ Host. Модули импортируют друг друга только отсюда.
// v0 = SPEC §4.1 дословно + дополнения ADR-0005 и ADR-0007 (помечены «v0+»). v1 = v0 + ADR-0013 (помечены «v1»), только
// добавления. Владелец — naezo; изменение экспортов — ADR.

/** v1 (ADR-0013): артборды, которые есть в каждом ките (KIT.md) — для kit-lint и проверки дропнутого .riv. */
export const KIT_PRIMITIVES = [
  'Surface', 'Text', 'Number', 'Button', 'Input', 'Toggle', 'Slider',
  'Select', 'MenuItem', 'Tab', 'Tag', 'Divider', 'Progress',
  'Bar', 'Arc', 'Segment', 'Dot', 'Ghost', 'Image', 'Scrim', 'Fallback',
] as const;

/** v1 (ADR-0013): примитивы без артборда в ките — хост рисует их сам: векторный график, компонент из своего .riv, иконка. */
export const HOST_PRIMITIVES = ['Chart', 'Custom', 'Icon'] as const;

/** v0+: рантайм-список примитивов — для отладочного рендерера и проверки сцен. */
export const PRIMITIVES = [...KIT_PRIMITIVES, ...HOST_PRIMITIVES] as const;

/** Имя артборда в ките (`KIT_PRIMITIVES`) или примитив хоста (`HOST_PRIMITIVES`). */
export type Primitive = (typeof PRIMITIVES)[number];

export interface Rect { x: number; y: number; w: number; h: number }

/** v0+: рантайм-список ролей интерактивных узлов. */
export const ROLES = ['button', 'input', 'toggle', 'slider', 'select', 'tab'] as const;
export type Role = (typeof ROLES)[number];

export interface SceneNode {
  /**
   * Стабильный между чанками: `${statementId}/${путь внутри компонента}` (у корня компонента — без пути).
   * Уникален в сцене. Один ключ — один примитив на весь стрим: хосту достаточно diff по ключам
   * (ключ пропал — `exit`, появился — `enter`, остался — меняются только rect и props).
   * Призрак неразрешённой ссылки `x` имеет ключ `x/~ghost`; когда ссылка разрешилась, он пропадает, а
   * появляются узлы `x`, `x/…` (SPEC §5.5).
   */
  key: string;
  primitive: Primitive;        // = имя артборда в ките
  rect: Rect;                  // CSS px, координаты сцены
  z: number;                   // порядок отрисовки; при равенстве — порядок в `Scene.nodes`
  clip?: Rect;                 // модалки, скролл-контейнеры
  rotate?: number;             // радианы по часовой (ось y вниз), вокруг центра rect; для Segment
  props: Record<string, string | number | boolean>; // = свойства view model артборда (SPEC §4.3, KIT.md)
  role?: Role;                 // интерактивность
  label?: string;              // для DOM-зеркала и скринридера
  /** v1: узел изменён последним `applyPatch` (ключ начинается с изменённого statement): хост даёт триггер `patched`. Держится до следующего изменения текста. */
  justPatched?: boolean;
  /** v1: данные примитива `Chart`. */
  chart?: ChartPayload;
  /** v1: примитив `Custom` — компонент из зарегистрированного .riv (`CustomComponentSpec`); его свойства VM — в `props`. */
  custom?: { component: string; artboard: string; aspectRatio?: number };
}

/** v1: серия графика; `null` — точки нет. */
export interface ChartSeries { name: string; values: (number | null)[] }

/**
 * v1 (ADR-0013): данные примитива `Chart` — чистый JSON, без Rive. Ключ узла не меняется при патче
 * `BarChart ↔ LineChart ↔ AreaChart`: хост видит смену `kind` на том же ключе и морфит форму.
 */
export interface ChartPayload {
  kind: 'bar' | 'line' | 'area';
  /** `bar`: `grouped` | `stacked`; `line` и `area`: `natural` | `linear` | `step`. */
  variant?: 'grouped' | 'stacked' | 'natural' | 'linear' | 'step';
  /** `bar`: столбцы горизонтальные. */
  horizontal?: boolean;
  labels: string[];
  series: ChartSeries[];
  xLabel?: string;
  yLabel?: string;
}

/**
 * v1 (ADR-0013): фаза стрима для глобальной VM `Stream`. Core отдаёт `idle`, `streaming`, `settled`, `error`;
 * `stalled` выставляет хост по своим часам (в Core часов нет). `patchedKeys` — ключи узлов с `justPatched`.
 */
export interface StreamTelemetry { phase: 'idle' | 'streaming' | 'stalled' | 'settled' | 'error'; patchedKeys?: string[] }

/** `nodes` — в порядке обхода дерева: по нему хост считает задержку появления (`enterStagger`). */
export interface Scene { width: number; height: number; nodes: SceneNode[]; /** v1 */ stream?: StreamTelemetry }

export type HostEvent =
  | { type: 'click'; key: string }
  /** v1: `selectionEnd` — другой конец выделения (индекс символа), если оно не пусто; Core отдаёт его в `Input.props.selectionEnd`. */
  | { type: 'input'; key: string; value: string; caret: number; selectionEnd?: number }
  | { type: 'change'; key: string; value: number | boolean | string }
  | { type: 'focus' | 'blur'; key: string }
  /** v0+ (ADR-0007): Enter в однострочном поле `key`; Core выполняет действие формы-предка, без формы — ничего. */
  | { type: 'submit'; key: string }
  /** v0+ (egl.40): клик мимо узлов, по узлу без роли или по Scrim, Escape; Core закрывает открытое меню Select. Не по blur: при Tab blur(Select) приходит раньше focus(пункта). */
  | { type: 'dismiss' }
  /** v1 (ADR-0013): State Machine компонента `Custom` изменила записываемое свойство VM; Core пишет значение в привязанный `$state`. */
  | { type: 'vmChange'; key: string; prop: string; value: string | number | boolean }
  /** v1 (ADR-0013): Rive Event или trigger компонента `Custom`; Core выполняет действие из одноимённого пропса. */
  | { type: 'vmEvent'; key: string; event: string; payload?: Record<string, unknown> };

/** v0+ (ADR-0007): событие действия в том виде, в каком его выдаёт рантайм языка; сверяется в conformance L2. */
export interface ActionEvent {
  /** `continue_conversation`, `open_url` или имя кастомного действия. */
  type: string;
  params: Record<string, unknown>;
  humanFriendlyMessage: string;
  /** Значения полей на момент действия. */
  formState?: Record<string, unknown>;
  /** Форма, из которой пришло действие. */
  formName?: string;
}

export interface KitTokens {   // глобальная view model `Tokens` в .riv
  space: number; radius: number; textScale: number;
  springStiffness: number; springDamping: number; enterStagger: number;
  /** v1: цвет фона холста, ARGB; нет — хост берёт свой. */
  bg?: number;
  /** v1 (ADR-0019): цвета серий `Chart`, ARGB, из `chart1…chart6` VM `Tokens`; нет — хост берёт свою палитру. */
  chart?: number[];
  /** v1 (ADR-0021): узор фона под холстом: `dots` поле точек, `grid` сетка с линейками, `metal` металл с трассами; нет — заливка `bg`. */
  backdrop?: 'dots' | 'grid' | 'metal';
  /** v1 (ADR-0021): цвет узора фона и волны импульса, ARGB; нет — хост берёт свой к `bg`. */
  backdropInk?: number;
  /** v1 (ADR-0021): заливка под линией `Chart`: `gradient` к прозрачному, `hatch` штриховка; нет — сплошная с альфой (ADR-0019). */
  chartArea?: 'gradient' | 'hatch';
  /** v1 (ADR-0021): горизонтальная сетка `Chart` пунктиром или точками; нет — без сетки. */
  chartGrid?: 'dashed' | 'dotted';
  /** v1 (ADR-0021): толщина линии `Chart`, CSS px; нет — толщина хоста. */
  chartLine?: number;
  /** v1 (ADR-0021): свечение линии `Chart` (фосфор), радиус размытия в CSS px; нет или 0 — без свечения. */
  chartGlow?: number;
  /**
   * v1 (KIT.md `Slider.bent`): облик `Slider`, который хост рисует изогнутым, пока его тянут, — поля `Tokens.slider<Key>`
   * все сразу: цвета ARGB дорожки, её заполненной части, рисок, бегунка и чернил (риска под бегунком, баббл значения),
   * толщина дорожки и размер бегунка в CSS px. Нет — хост не гнёт `Slider`.
   */
  slider?: { track: number; fill: number; tick: number; knob: number; ink: number; line: number; knobW: number; knobH: number };
}

export interface Kit {
  tokens: KitTokens;
  /** `style` — значение `Text.style` (h1…code) или имя примитива с текстом (`Button`, `Input`, `Tag`, …). */
  measure(style: string, text: string, maxWidth: number): { w: number; h: number };
}

/** v0+: ошибка программы. Коды — language.md §8 (`unknown-component`, `parse-failed`, …). */
export interface CoreError { code: string; statementId?: string; message: string }

export interface Core {
  push(chunk: string): void;
  end(): void;
  reset(program?: string): void;
  applyPatch(chunk: string, done: boolean): void; // инкрементальное редактирование
  setKit(kit: Kit): void;
  layout(width: number): Scene;
  dispatch(e: HostEvent): void;
  onChange(cb: () => void): () => void;
  /** ToAssistant, OpenUrl, кастомные. v0+ (ADR-0007): `event` — исходное событие; хосту достаточно `action` и `args`. */
  onHostAction(cb: (a: { action: string; args: unknown[]; event?: ActionEvent }) => void): () => void;
  focusedKey(): string | null;
  /** v0+: ошибки для отладочной панели; до `end()` — пустой список (SPEC §5.1 п.4). */
  errors(): CoreError[];
  /** v0+: снимок `$state` (отладка, L2, проверка hot-swap). */
  state(): Record<string, unknown>;
  /** v1 (ADR-0017): ставит значения `$state`; вход — то, что вернул `state()`, целиком или частью. Как ввод пользователя. */
  restoreState(values: Record<string, unknown>): void;
  /**
   * v1 (ADR-0013): добавляет компоненты из .riv к библиотеке (поверх `CoreOptions.customComponents`, одноимённые
   * заменяются) и возвращает расширенную спеку — из неё собирают системный промпт. Текст и `$state` сохраняются.
   */
  registerCustomComponents(specs: CustomComponentSpec[]): LibrarySpec;
}

/** v1 (ADR-0013): свойство VM кастомного компонента. Чистый JSON: Core не импортирует Rive (INV-10). */
export interface CustomComponentProp {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'trigger' | 'image';
  enumValues?: string[];
  /** Записываемое из State Machine: в сигнатуре — `$binding<T>`. */
  bindable?: boolean;
  defaultValue?: string | number | boolean;
  description?: string;
}

/** v1 (ADR-0013): компонент OpenUI Lang, нарисованный артбордом произвольного .riv. Хост получает описание инспектором файла. */
export interface CustomComponentSpec {
  /** Имя в OpenUI Lang, например `Gauge`. */
  name: string;
  /** Имя артборда в .riv. */
  artboard: string;
  description?: string;
  /** Ширина / высота артборда: раскладка не сплющивает виджет. */
  aspectRatio?: number;
  /** Высота по умолчанию, CSS px. */
  defaultHeight?: number;
  /** Порядок = позиционный порядок аргументов. */
  props: CustomComponentProp[];
  /** Имена Rive Events и triggers, которые становятся действиями. */
  events?: string[];
}

/** v0+: определение в JSON Schema библиотеки (props компонента, аргументы функции). */
export type LibrarySchemaDef = { properties?: Record<string, unknown>; [keyword: string]: unknown };

/** v0+: объявление функции или действия в `schema.functions` / `schema.actions`. */
export interface LibraryCallSchema {
  description?: string;
  params: LibrarySchemaDef;
  returns?: Record<string, unknown>;
}

/** v0+: формат `spec/openui-library.json` и `library.json` фикстур (структурно совместим с `LibraryJSONSchema` lang-core). */
export interface LibrarySpec {
  id?: string;
  version?: string;
  root: string;
  /** `$defs[Имя].properties` — props (порядок = позиционный), `functions[N].params.properties` — аргументы. */
  schema: {
    $defs?: Record<string, LibrarySchemaDef>;
    properties?: Record<string, unknown>;
    functions?: Record<string, LibraryCallSchema>;
    actions?: Record<string, LibraryCallSchema>;
  };
  components: Record<string, { signature: string; description?: string }>;
}

/** v0+: параметры фабрики `createCore` (экспортируется из `src/index.ts`). */
export interface CoreOptions {
  /**
   * Спека библиотеки: содержимое `spec/openui-library.json` или `library.json` фикстур conformance.
   * По умолчанию — `openuiLibrary`. Формат — `docs/architecture/contracts/lang-core.md` («Формат library.json»).
   */
  library?: LibrarySpec;
  /**
   * Призраки неразрешённых ссылок — диагностический слой. v1 (ADR-0013): по умолчанию `false` — режим `strict`
   * (R-6, language.md §4.5 «No placeholders»), так идут L1/L2; `true` включает песочница в X-Ray.
   */
  ghosts?: boolean;
  /** v1 (ADR-0013): компоненты из .riv, известные с самого начала; позже — `Core.registerCustomComponents`. */
  customComponents?: CustomComponentSpec[];
  /** Инструменты для `Query`/`Mutation`: имя → async-функция. */
  tools?: Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
  /** Кастомные функции `@Name(args)`: чистые, синхронные. */
  functions?: Record<string, (...args: unknown[]) => unknown>;
}

export type CreateCore = (opts?: CoreOptions) => Core;

const isRect = (r: unknown): boolean =>
  typeof r === 'object' && r !== null &&
  (['x', 'y', 'w', 'h'] as const).every((k) => Number.isFinite((r as Record<string, unknown>)[k]));

const isChart = (c: unknown): boolean => {
  const p = c as Partial<ChartPayload> | null;
  return typeof p === 'object' && p !== null && ['bar', 'line', 'area'].includes(p.kind as string) &&
    Array.isArray(p.labels) && p.labels.every((l) => typeof l === 'string') &&
    Array.isArray(p.series) && p.series.every((x) => typeof x?.name === 'string' && Array.isArray(x.values) && x.values.every((v) => v === null || Number.isFinite(v)));
};

/**
 * Рантайм-проверка, что значение — корректная `Scene`. Пустой список = сцена годна.
 * Для JSON-сцен (TS не сужает `string` из JSON до `Primitive`), тестов Core и fake Core.
 */
export function sceneProblems(scene: unknown): string[] {
  const s = scene as { width?: unknown; height?: unknown; nodes?: unknown };
  if (typeof s !== 'object' || s === null) return ['сцена не объект'];
  const out: string[] = [];
  if (!Number.isFinite(s.width) || !Number.isFinite(s.height)) out.push('width/height не числа');
  const st = (s as { stream?: { phase?: unknown } }).stream;
  if (st !== undefined && !['idle', 'streaming', 'stalled', 'settled', 'error'].includes(st?.phase as string)) out.push('stream.phase');
  if (!Array.isArray(s.nodes)) return [...out, 'nodes не массив'];
  const seen = new Set<string>();
  for (const n of s.nodes as Record<string, unknown>[]) {
    const at = `узел ${JSON.stringify(n?.key)}`;
    if (typeof n !== 'object' || n === null) { out.push('узел не объект'); continue; }
    if (typeof n.key !== 'string' || n.key === '') out.push(`${at}: пустой key`);
    else if (seen.has(n.key)) out.push(`${at}: key повторяется`);
    else seen.add(n.key);
    if (!(PRIMITIVES as readonly unknown[]).includes(n.primitive)) out.push(`${at}: неизвестный primitive ${String(n.primitive)}`);
    if (!isRect(n.rect)) out.push(`${at}: rect`);
    if (n.clip !== undefined && !isRect(n.clip)) out.push(`${at}: clip`);
    if (!Number.isFinite(n.z)) out.push(`${at}: z`);
    if (n.rotate !== undefined && !Number.isFinite(n.rotate)) out.push(`${at}: rotate`);
    if (n.role !== undefined && !(ROLES as readonly unknown[]).includes(n.role)) out.push(`${at}: role`);
    if (n.label !== undefined && typeof n.label !== 'string') out.push(`${at}: label`);
    if (n.justPatched !== undefined && typeof n.justPatched !== 'boolean') out.push(`${at}: justPatched`);
    if ((n.primitive === 'Chart') !== (n.chart !== undefined) || (n.chart !== undefined && !isChart(n.chart))) out.push(`${at}: chart`);
    const cu = n.custom as { component?: unknown; artboard?: unknown } | undefined;
    if ((n.primitive === 'Custom') !== (cu !== undefined) || (cu !== undefined && (typeof cu?.component !== 'string' || typeof cu?.artboard !== 'string'))) out.push(`${at}: custom`);
    const props = n.props;
    if (typeof props !== 'object' || props === null || Array.isArray(props)) out.push(`${at}: props`);
    else for (const [k, v] of Object.entries(props)) {
      if (!['string', 'boolean'].includes(typeof v) && !Number.isFinite(v)) out.push(`${at}: props.${k}`);
    }
  }
  return out;
}

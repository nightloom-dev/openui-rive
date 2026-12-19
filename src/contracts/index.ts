// Контракт Core ↔ Host. Модули импортируют друг друга только отсюда.
// v0 = SPEC §4.1 дословно + дополнения ADR-0005 и ADR-0007 (помечены «v0+»). Владелец — naezo; изменение экспортов —
// ADR naezo и approve лида unwinned (PHASE0 §3).

/** v0+: рантайм-список примитивов — для kit-lint, отладочного рендерера и проверки сцен. */
export const PRIMITIVES = [
  'Surface', 'Text', 'Number', 'Button', 'Input', 'Toggle', 'Slider',
  'Select', 'MenuItem', 'Tab', 'Tag', 'Divider', 'Progress',
  'Bar', 'Arc', 'Segment', 'Dot', 'Ghost', 'Image', 'Scrim', 'Fallback',
] as const;

/** Имя артборда в ките. */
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
}

/** `nodes` — в порядке обхода дерева: по нему хост считает задержку появления (`enterStagger`). */
export interface Scene { width: number; height: number; nodes: SceneNode[] }

export type HostEvent =
  | { type: 'click'; key: string }
  | { type: 'input'; key: string; value: string; caret: number }
  | { type: 'change'; key: string; value: number | boolean | string }
  | { type: 'focus' | 'blur'; key: string }
  /** v0+ (ADR-0007): Enter в однострочном поле `key`; Core выполняет действие формы-предка, без формы — ничего. */
  | { type: 'submit'; key: string }
  /** v0+ (egl.40): клик мимо узлов, по узлу без роли или по Scrim, Escape; Core закрывает открытое меню Select. Не по blur: при Tab blur(Select) приходит раньше focus(пункта). */
  | { type: 'dismiss' };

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
  /** Призраки неразрешённых ссылок. По умолчанию `true`; `false` — режим `strict` (R-6), так идут L1/L2. */
  ghosts?: boolean;
  /** Инструменты для `Query`/`Mutation`: имя → async-функция. */
  tools?: Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
  /** Кастомные функции `@Name(args)`: чистые, синхронные. */
  functions?: Record<string, (...args: unknown[]) => unknown>;
}

export type CreateCore = (opts?: CoreOptions) => Core;

const isRect = (r: unknown): boolean =>
  typeof r === 'object' && r !== null &&
  (['x', 'y', 'w', 'h'] as const).every((k) => Number.isFinite((r as Record<string, unknown>)[k]));

/**
 * Рантайм-проверка, что значение — корректная `Scene`. Пустой список = сцена годна.
 * Для JSON-сцен (TS не сужает `string` из JSON до `Primitive`), тестов Core и fake Core.
 */
export function sceneProblems(scene: unknown): string[] {
  const s = scene as { width?: unknown; height?: unknown; nodes?: unknown };
  if (typeof s !== 'object' || s === null) return ['сцена не объект'];
  const out: string[] = [];
  if (!Number.isFinite(s.width) || !Number.isFinite(s.height)) out.push('width/height не числа');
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
    const props = n.props;
    if (typeof props !== 'object' || props === null || Array.isArray(props)) out.push(`${at}: props`);
    else for (const [k, v] of Object.entries(props)) {
      if (!['string', 'boolean'].includes(typeof v) && !Number.isFinite(v)) out.push(`${at}: props.${k}`);
    }
  }
  return out;
}

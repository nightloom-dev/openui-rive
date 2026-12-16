// Internal core module contract: components → VNode → layout → Scene.
import type { ChartPayload, CoreError, Primitive, Role } from '../../contracts/index';

export type Props = Record<string, string | number | boolean>;

/** Length: number in `KitTokens.space` units (theme controls geometry); `'50%'` of parent; `'1px'` pixels. */
export type Len = number | `${number}%` | `${number}px`;

/** Flexbox subset translated into Yoga by the layout engine. */
export interface VStyle {
  dir?: 'row' | 'column';                              // defaults to column
  wrap?: boolean;
  gap?: Len;
  pad?: Len | [vertical: Len, horizontal: Len];
  w?: Len; h?: Len; minW?: Len; minH?: Len; maxW?: Len;
  grow?: number; shrink?: number;
  align?: 'start' | 'center' | 'end' | 'stretch';      // cross-axis alignment
  justify?: 'start' | 'center' | 'end' | 'between';    // main-axis alignment
  self?: 'start' | 'center' | 'end' | 'stretch';
  /** Out-of-flow positioning: `true` fills parent, object specifies edge insets. */
  absolute?: boolean | { top?: Len; left?: Len; right?: Len; bottom?: Len };
  aspect?: number;
}

export interface Handlers {
  click?(): void;
  input?(value: string, caret: number, selectionEnd?: number): void;
  change?(value: number | boolean | string): void;
  /** Enter key in a single-line form field. */
  submit?(): void;
  /** `Custom` node: State Machine mutated a VM property / fired a Rive Event. */
  vmChange?(prop: string, value: unknown): void;
  vmEvent?(event: string, payload?: Record<string, unknown>): void;
  /** HostEvent `blur`: marks field as touched. */
  blur?(): void;
}

export interface VNode {
  /** Key segment within a component, unique among siblings; `''` for component root. */
  id: string;
  /** Omitted for layout-only containers (not emitted into the scene). */
  primitive?: Primitive;
  props?: Props;
  style?: VStyle;
  /** Text leaf: sized via `Kit.measure(style, text, maxWidth)`. Ignored on nodes with children. */
  text?: { style: string; text: string };
  role?: Role;
  label?: string;
  /** `Custom` node: component loaded from a `.riv` file. */
  custom?: { component: string; artboard: string; aspectRatio?: number };
  /** `Chart` node: chart payload. */
  chart?: ChartPayload;
  /** Clip descendants to this node's rect (scroll containers, modals). */
  clip?: boolean;
  /** Event handlers; only active on nodes with a `primitive` (dispatched by scene node key). */
  on?: Handlers;
  /** Field validation error (when touched): FormControl renders it beneath the field; not emitted into the scene. */
  error?: string;
  children?: VNode[];
  /** Paragraph with inline formatting: leaf Text segments (id, props, text, role, label, on); layout wraps words across segments and emits scene nodes `key`, `key.1`… Without primitive or children. */
  flow?: VNode[];
  /**
   * Line segment between two points in parent content-box fractions (rect minus padding, 0..1), out of flow:
   * layout computes a rect (length × `style.h`) centered on the midpoint plus `rotate`. Used for Segment.
   */
  line?: [x1: number, y1: number, x2: number, y2: number];
  /** Node center in parent content-box fractions (0..1), out of flow; sized by `style.w`/`style.h`, or `measure` for text labels. Used for Dot and chart labels. */
  at?: [x: number, y: number];
  /** Above the whole scene: positioned relative to root with elevated z and no ancestor clip (for Modal). `'anchor'` places it below the parent rect (x, y + h), matching parent width, clamped to scene bounds (for Select). */
  overlay?: boolean | 'anchor';
  /**
   * Starts a new key prefix — `componentId` of the element that rendered this node. Set by the element renderer,
   * never by components. Scene node key is `owner` at component root and `owner/id/id…` for descendants.
   */
  owner?: string;
}

/** Evaluated OpenUI element (`ElementNode` from lang-core) consumed by component renderers. */
export interface El {
  typeName: string;
  props: Record<string, unknown>;
  /** Component call ID: statement name or `name.n` for inline calls. Prefix for scene keys. */
  componentId?: string;
  statementId?: string;
  partial?: boolean;
}

/** Input field handle: either a `$binding` or a form field. */
export interface Field { value: unknown; set(value: unknown): void }

/** Context passed by Core to components. Components stay pure; state and side effects live here. */
export interface Ctx {
  /** True while streaming. */
  readonly streaming: boolean;
  /** Ghost placeholder mode from `CoreOptions.ghosts`. */
  readonly ghosts: boolean;
  /** While streaming: statement ID still being written (last line without a trailing newline). */
  readonly tail?: string;
  /** Ancestor form name (set by `Form` via `within`). */
  readonly formName?: string;
  /**
   * Convert a prop value into VNodes: nested elements render via their components, other values are skipped.
   * Unresolved references emit a `Ghost` in place when ghost mode is enabled.
   */
  children(el: El, prop: string): VNode[];
  /** Click handler for an action prop (`Button.action`); `undefined` if no action is bound. */
  action(el: El, prop: string, label: string): (() => void) | undefined;
  /** Click handler for Markdown links: emits an `OpenUrl` host action with this URL (same as `@OpenUrl`). */
  openUrl?(url: string): () => void;
  /** Input field `name`: backed by `$binding` on prop `valueProp` (default `'value'`) or by the enclosing form. */
  field(el: El, name: string, valueProp?: string): Field;
  /** Component-local UI state (active tab, Select open state, caret): stored in Core keyed by `componentId`. */
  local<T>(el: El, name: string, initial: T): [value: T, set: (value: T) => void];
  /** Submit handler for the ancestor form; set by `Form` via `within`, undefined outside a form. */
  readonly submit?: () => void;
  /** Report a render error for the current frame (component exception, depth limit); surfaced by `errors()` after `end()`. */
  report?(e: CoreError): void;
  /** Field validation rules (lang-core rules): `error` is set once touched (tracked in `ctx.local`, not `$state`); `touch` marks touched. Invalid fields block form submit. */
  check?(el: El, value: unknown): { error?: string; touch(): void };
  /** Create a child context bound to a form. */
  within(formName: string, submit?: () => void): Ctx;
}

/** Library component renderer: element → primitive VNode tree. Root uses `id: ''`; `owner` is attached by the renderer. */
export type ComponentFn = (el: El, ctx: Ctx) => VNode;

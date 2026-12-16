// Core ↔ Host contract. Modules only import each other through this file.

/** Artboards present in every kit (KIT.md) — used by kit-lint and for validating a dropped .riv. */
export const KIT_PRIMITIVES = [
  'Surface', 'Text', 'Number', 'Button', 'Input', 'Toggle', 'Slider',
  'Select', 'MenuItem', 'Tab', 'Tag', 'Divider', 'Progress',
  'Bar', 'Arc', 'Segment', 'Dot', 'Ghost', 'Image', 'Scrim', 'Fallback',
] as const;

/** Primitives without an artboard in the kit — rendered directly by the host: vector chart, custom .riv component, icon. */
export const HOST_PRIMITIVES = ['Chart', 'Custom', 'Icon'] as const;

/** Runtime list of all primitives — used by the debug renderer and scene validation. */
export const PRIMITIVES = [...KIT_PRIMITIVES, ...HOST_PRIMITIVES] as const;

/** Artboard name in a kit (`KIT_PRIMITIVES`) or host-drawn primitive (`HOST_PRIMITIVES`). */
export type Primitive = (typeof PRIMITIVES)[number];

export interface Rect { x: number; y: number; w: number; h: number }

/** Runtime list of interactive node roles. */
export const ROLES = ['button', 'input', 'toggle', 'slider', 'select', 'tab'] as const;
export type Role = (typeof ROLES)[number];

export interface SceneNode {
  /**
   * Stable across chunks: `${statementId}/${path within component}` (no path for component root).
   * Unique within a scene. One key maps to one primitive for the entire stream so the host can diff by key
   * (removed key → `exit`, new key → `enter`, kept key → only rect and props change).
   * A ghost for an unresolved reference `x` has key `x/~ghost`; once resolved, it disappears and
   * nodes `x`, `x/…` appear.
   */
  key: string;
  primitive: Primitive;        // = artboard name in the kit
  rect: Rect;                  // CSS px, scene coordinates
  z: number;                   // draw order; ties preserve order in `Scene.nodes`
  clip?: Rect;                 // modals, scroll containers
  rotate?: number;             // clockwise radians (y axis points down), around rect center; used for Segment
  props: Record<string, string | number | boolean>; // = artboard view model properties (KIT.md)
  role?: Role;                 // interactivity
  label?: string;              // for the DOM accessibility mirror and screen readers
  /** Node modified by the latest `applyPatch` (key starts with the patched statement): host fires the `patched` trigger. Held until the next text change. */
  justPatched?: boolean;
  /** Payload for the `Chart` primitive. */
  chart?: ChartPayload;
  /** Payload for the `Custom` primitive — a component from a registered .riv (`CustomComponentSpec`); its VM properties live in `props`. */
  custom?: { component: string; artboard: string; aspectRatio?: number };
}

/** Chart data series; `null` marks a missing point. */
export interface ChartSeries { name: string; values: (number | null)[] }

/**
 * Payload for the `Chart` primitive — pure JSON, no Rive dependency. The node key stays stable across
 * `BarChart ↔ LineChart ↔ AreaChart` patches so the host sees `kind` change on the same key and morphs the shape.
 */
export interface ChartPayload {
  kind: 'bar' | 'line' | 'area';
  /** `bar`: `grouped` | `stacked`; `line` and `area`: `natural` | `linear` | `step`. */
  variant?: 'grouped' | 'stacked' | 'natural' | 'linear' | 'step';
  /** `bar`: horizontal bars. */
  horizontal?: boolean;
  labels: string[];
  series: ChartSeries[];
  xLabel?: string;
  yLabel?: string;
}

/**
 * Stream phase for the global `Stream` view model. Core emits `idle`, `streaming`, `settled`, `error`;
 * `stalled` is set by the host on its own clock (Core has no timers). `patchedKeys` lists keys with `justPatched`.
 */
export interface StreamTelemetry { phase: 'idle' | 'streaming' | 'stalled' | 'settled' | 'error'; patchedKeys?: string[] }

/** `nodes` are in tree traversal order, used by the host to compute `enterStagger` delays. */
export interface Scene { width: number; height: number; nodes: SceneNode[]; stream?: StreamTelemetry }

export type HostEvent =
  | { type: 'click'; key: string }
  /** `selectionEnd` is the other end of the selection (character index) when non-empty; Core forwards it to `Input.props.selectionEnd`. */
  | { type: 'input'; key: string; value: string; caret: number; selectionEnd?: number }
  | { type: 'change'; key: string; value: number | boolean | string }
  | { type: 'focus' | 'blur'; key: string }
  /** Enter in a single-line input `key`; Core triggers the ancestor form's action, or does nothing outside a form. */
  | { type: 'submit'; key: string }
  /** Click outside nodes, on a non-interactive node or Scrim, or Escape; Core closes an open Select menu. Not triggered on blur because Tab blurs Select before focusing an item. */
  | { type: 'dismiss' }
  /** A `Custom` component's State Machine wrote a bindable VM property; Core updates the bound `$state`. */
  | { type: 'vmChange'; key: string; prop: string; value: string | number | boolean }
  /** Rive Event or trigger from a `Custom` component; Core invokes the action from the matching prop. */
  | { type: 'vmEvent'; key: string; event: string; payload?: Record<string, unknown> };

/** Action event emitted by the language runtime. */
export interface ActionEvent {
  /** `continue_conversation`, `open_url`, or a custom action name. */
  type: string;
  params: Record<string, unknown>;
  humanFriendlyMessage: string;
  /** Field values at the time the action fired. */
  formState?: Record<string, unknown>;
  /** Form that originated the action. */
  formName?: string;
}

export interface KitTokens {   // global `Tokens` view model in .riv
  space: number; radius: number; textScale: number;
  springStiffness: number; springDamping: number; enterStagger: number;
  /** Canvas background color, ARGB; when omitted, the host uses its default. */
  bg?: number;
  /** `Chart` series colors, ARGB, from `chart1…chart6` in the `Tokens` VM; when omitted, the host uses its default palette. */
  chart?: number[];
  /** Backdrop pattern under the canvas: `dots` dot field, `grid` grid with rulers, `metal` brushed metal with traces; when omitted, solid `bg` fill. */
  backdrop?: 'dots' | 'grid' | 'metal';
  /** Backdrop pattern and pulse wave color, ARGB; when omitted, the host derives one from `bg`. */
  backdropInk?: number;
  /** Fill under a `Chart` line: `gradient` fading to transparent, `hatch` diagonal hatching; when omitted, flat alpha fill. */
  chartArea?: 'gradient' | 'hatch';
  /** Horizontal `Chart` grid lines: dashed or dotted; when omitted, no grid. */
  chartGrid?: 'dashed' | 'dotted';
  /** `Chart` line stroke width in CSS px; when omitted, host default. */
  chartLine?: number;
  /** `Chart` line glow (phosphor) blur radius in CSS px; omitted or 0 disables glow. */
  chartGlow?: number;
  /**
   * Style for a `Slider` drawn bent by the host while dragged (`KIT.md` `Slider.bent`) — all `Tokens.slider<Key>` fields
   * together: ARGB colors for track, fill, ticks, knob, and ink (tick under knob, value bubble),
   * plus track thickness and knob dimensions in CSS px. When omitted, the host does not bend `Slider`.
   */
  slider?: { track: number; fill: number; tick: number; knob: number; ink: number; line: number; knobW: number; knobH: number };
}

export interface Kit {
  tokens: KitTokens;
  /** `style` is a `Text.style` value (`h1`…`code`) or a text-bearing primitive name (`Button`, `Input`, `Tag`, …). */
  measure(style: string, text: string, maxWidth: number): { w: number; h: number };
}

/** Program error with OpenUI Lang error code (`unknown-component`, `parse-failed`, …). */
export interface CoreError { code: string; statementId?: string; message: string }

export interface Core {
  push(chunk: string): void;
  end(): void;
  reset(program?: string): void;
  applyPatch(chunk: string, done: boolean): void; // incremental editing
  setKit(kit: Kit): void;
  layout(width: number): Scene;
  dispatch(e: HostEvent): void;
  onChange(cb: () => void): () => void;
  /** ToAssistant, OpenUrl, and custom actions. `event` is the raw action event; hosts only need `action` and `args`. */
  onHostAction(cb: (a: { action: string; args: unknown[]; event?: ActionEvent }) => void): () => void;
  focusedKey(): string | null;
  /** Errors for the debug panel; empty until `end()` is called. */
  errors(): CoreError[];
  /** Snapshot of `$state` (useful for debugging, tests, and hot-swap checks). */
  state(): Record<string, unknown>;
  /** Sets `$state` values from a full or partial snapshot returned by `state()`, as if entered by the user. */
  restoreState(values: Record<string, unknown>): void;
  /**
   * Registers custom `.riv` components onto the library (layered over `CoreOptions.customComponents`, replacing
   * same-named entries) and returns the extended library spec for building the system prompt. Preserves text and `$state`.
   */
  registerCustomComponents(specs: CustomComponentSpec[]): LibrarySpec;
}

/** VM property of a custom component. Pure JSON so Core stays independent of Rive. */
export interface CustomComponentProp {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'trigger' | 'image';
  enumValues?: string[];
  /** Writable from the State Machine: becomes `$binding<T>` in the component signature. */
  bindable?: boolean;
  defaultValue?: string | number | boolean;
  description?: string;
}

/** OpenUI Lang component backed by an artboard from an arbitrary `.riv`. Produced by inspecting the file on the host. */
export interface CustomComponentSpec {
  /** OpenUI Lang component name, e.g. `Gauge`. */
  name: string;
  /** Artboard name inside the `.riv` file. */
  artboard: string;
  description?: string;
  /** Artboard width / height ratio so layout does not distort the widget. */
  aspectRatio?: number;
  /** Default height in CSS px. */
  defaultHeight?: number;
  /** Order matches the positional argument order. */
  props: CustomComponentProp[];
  /** Rive Event and trigger names exposed as actions. */
  events?: string[];
}

/** JSON Schema definition in the library (component props or function arguments). */
export type LibrarySchemaDef = { properties?: Record<string, unknown>; [keyword: string]: unknown };

/** Function or action declaration in `schema.functions` / `schema.actions`. */
export interface LibraryCallSchema {
  description?: string;
  params: LibrarySchemaDef;
  returns?: Record<string, unknown>;
}

/** Format of `spec/openui-library.json` and test fixture `library.json` (structurally compatible with lang-core `LibraryJSONSchema`). */
export interface LibrarySpec {
  id?: string;
  version?: string;
  root: string;
  /** `$defs[Name].properties` defines props (key order = positional order); `functions[N].params.properties` defines arguments. */
  schema: {
    $defs?: Record<string, LibrarySchemaDef>;
    properties?: Record<string, unknown>;
    functions?: Record<string, LibraryCallSchema>;
    actions?: Record<string, LibraryCallSchema>;
  };
  components: Record<string, { signature: string; description?: string }>;
}

/** Options for the `createCore` factory (exported from `src/index.ts`). */
export interface CoreOptions {
  /**
   * Library spec: contents of `spec/openui-library.json` or a fixture `library.json`.
   * Defaults to `openuiLibrary`.
   */
  library?: LibrarySpec;
  /**
   * Diagnostic ghost placeholders for unresolved references. Defaults to `false` (strict mode, no placeholders);
   * enabled in playground X-Ray mode.
   */
  ghosts?: boolean;
  /** Custom `.riv` components available from initialization; more can be added via `Core.registerCustomComponents`. */
  customComponents?: CustomComponentSpec[];
  /** Tools for `Query`/`Mutation`: name → async handler. */
  tools?: Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
  /** Custom `@Name(args)` functions: pure and synchronous. */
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
 * Runtime validator confirming a value is a valid `Scene`. Empty array means the scene is valid.
 * Used for JSON fixtures (TS widens JSON `primitive` to `string`), Core tests, and mock Core instances.
 */
export function sceneProblems(scene: unknown): string[] {
  const s = scene as { width?: unknown; height?: unknown; nodes?: unknown };
  if (typeof s !== 'object' || s === null) return ['scene is not an object'];
  const out: string[] = [];
  if (!Number.isFinite(s.width) || !Number.isFinite(s.height)) out.push('width/height must be finite numbers');
  const st = (s as { stream?: { phase?: unknown } }).stream;
  if (st !== undefined && !['idle', 'streaming', 'stalled', 'settled', 'error'].includes(st?.phase as string)) out.push('stream.phase');
  if (!Array.isArray(s.nodes)) return [...out, 'nodes is not an array'];
  const seen = new Set<string>();
  for (const n of s.nodes as Record<string, unknown>[]) {
    const at = `node ${JSON.stringify(n?.key)}`;
    if (typeof n !== 'object' || n === null) { out.push('node is not an object'); continue; }
    if (typeof n.key !== 'string' || n.key === '') out.push(`${at}: empty key`);
    else if (seen.has(n.key)) out.push(`${at}: duplicate key`);
    else seen.add(n.key);
    if (!(PRIMITIVES as readonly unknown[]).includes(n.primitive)) out.push(`${at}: unknown primitive ${String(n.primitive)}`);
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

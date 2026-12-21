// `openui-rive/web`: Core + the Rive host in one call, and the <openui-rive> element. Glue over the modules, like index.ts.
import type { RiveCanvas } from '@rive-app/webgl2-advanced';
import { createCore } from './index';
import type { Core, CoreOptions } from './contracts';
import { createHost, createMirror, loadKit, type Host, type KitMetrics, type KitSource, type LoadedKit } from './modules/web';

/** Version of the `rive.wasm` the default URL points at: the one of the `@rive-app/webgl2-advanced` this package is built with. */
export const RIVE_VERSION = '2.60.0';
export const DEFAULT_WASM_URL = `https://unpkg.com/@rive-app/webgl2-advanced@${RIVE_VERSION}/rive.wasm`;

type Bytes = Uint8Array | ArrayBuffer | string | URL;
/** A name of a built-in kit (`'blueprint'`), or your own: `.riv` bytes or URL, and its metrics (default: Blueprint's). */
export type KitOption = string | { riv: Bytes; metrics?: KitMetrics | string | URL };
export type HostAction = Parameters<Parameters<Core['onHostAction']>[0]>[0];
export type StreamSource = ReadableStream<Uint8Array | string> | AsyncIterable<string | Uint8Array> | Response;

export interface MountOptions {
  kit?: KitOption;
  /** Where `rive.wasm` is fetched from. Default: unpkg, the version of `RIVE_VERSION`. */
  wasmUrl?: string;
  /** A ready runtime (`await Rive(...)`); then `wasmUrl` is not used and `@rive-app/webgl2-advanced` is not imported. */
  rive?: RiveCanvas;
  /** Scene width in CSS px. Default: the width of the canvas parent, followed by a ResizeObserver. */
  width?: number;
  /** At most this height in CSS px; a taller scene scrolls inside the canvas. Default: the scene height. */
  height?: number;
  ghosts?: CoreOptions['ghosts'];
  customComponents?: CoreOptions['customComponents'];
  /** ToAssistant, OpenUrl, custom actions: `{ action, args, event }`. The host app decides what to do with them. */
  onAction?: (a: HostAction) => void;
  /** Hidden DOM layer for keyboard and screen readers over the canvas. Default: true. */
  mirror?: boolean;
  /** Aborting it destroys the mount. */
  signal?: AbortSignal;
}

export interface Mounted {
  /** Starts a new run (Core is reset), feeds it as the text arrives, `end()` at the end of the stream. Resolves when the
   *  stream ends or is replaced by the next `stream` call. */
  stream(source: StreamSource): Promise<void>;
  feed(text: string): void;
  end(): void;
  reset(text?: string): void;
  applyPatch(chunk: string, done: boolean): void;
  /** Hot-swap: the scene, state and focus stay. */
  setKit(kit: KitOption): Promise<void>;
  core: Core;
  host: Host;
  destroy(): void;
}

const bytes = async (b: Bytes) =>
  b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(await (await fetch(b)).arrayBuffer());

async function source(kit: KitOption): Promise<KitSource> {
  if (typeof kit === 'string') {
    if (kit !== 'blueprint') throw new Error(`unknown built-in kit "${kit}": only "blueprint" is shipped; pass { riv, metrics }`);
    return (await import('./kit-default')).defaultKit();
  }
  const m = kit.metrics;
  const metrics = m === undefined ? (await import('./kit-default')).defaultKit().then((k) => k.metrics)
    : typeof m === 'string' || m instanceof URL ? ((await (await fetch(m)).json()) as KitMetrics) : m;
  return { riv: await bytes(kit.riv), metrics: await metrics };
}

/** Text of a stream, decoded as UTF-8 across chunk borders; ends early when `signal` aborts. */
async function* texts(src: StreamSource, signal: AbortSignal): AsyncGenerator<string> {
  const dec = new TextDecoder();
  const text = (p: string | Uint8Array) => (typeof p === 'string' ? p : dec.decode(p, { stream: true }));
  const s = 'body' in src ? src.body : src;
  if (!s) throw new Error('the response has no body');
  if ('getReader' in s) {
    const r = s.getReader();
    const stop = () => void r.cancel().catch(() => {});
    signal.addEventListener('abort', stop, { once: true });
    try {
      for (let c = await r.read(); !c.done; c = await r.read()) yield text(c.value);
    } finally {
      signal.removeEventListener('abort', stop);
      await r.cancel().catch(() => {});
    }
  } else {
    // a hung source must not hold the promise: race each step against abort, then return() the iterator
    const it = s[Symbol.asyncIterator]();
    const aborted = new Promise<null>((res) => {
      if (signal.aborted) res(null);
      else signal.addEventListener('abort', () => res(null), { once: true });
    });
    try {
      for (;;) {
        const n = await Promise.race([it.next(), aborted]);
        if (!n || n.done || signal.aborted) return;
        yield text(n.value);
      }
    } finally {
      void Promise.resolve(it.return?.()).catch(() => {});
    }
  }
  const rest = dec.decode();
  if (rest && !signal.aborted) yield rest;
}

export async function mount(canvas: HTMLCanvasElement, options: MountOptions = {}): Promise<Mounted> {
  const { signal } = options;
  const rive = await (options.rive ?? (await import('@rive-app/webgl2-advanced')).default({ locateFile: () => options.wasmUrl ?? DEFAULT_WASM_URL }));
  let kit = await loadKit(rive, await source(options.kit ?? 'blueprint'));
  const core = createCore({ ghosts: options.ghosts, customComponents: options.customComponents });
  core.setKit(kit.kit);
  core.onHostAction((a) => options.onAction?.(a));
  const doc = canvas.ownerDocument as Document | undefined;
  const box = options.mirror === false || !doc ? undefined : doc.createElement('div');
  if (box) {
    Object.assign(box.style, { position: 'absolute', overflow: 'clip', pointerEvents: 'none' });
    canvas.after(box);
  }
  // ADR-0019: Chart is drawn on a 2D canvas over this one, in the same box.
  const layer = doc?.createElement('canvas');
  if (layer) {
    Object.assign(layer.style, { position: 'absolute', pointerEvents: 'none' });
    canvas.after(layer);
  }
  // ADR-0021 п.4: the kit's page (bg and pattern) on a 2D canvas under this one. Both positioned: the later one is on top.
  const back = doc?.createElement('canvas');
  if (back) {
    Object.assign(back.style, { position: 'absolute', pointerEvents: 'none' });
    if (doc!.defaultView?.getComputedStyle(canvas).position === 'static') canvas.style.position = 'relative';
    canvas.before(back);
  }
  const host = createHost(canvas, { rive, kit, core, height: options.height, mirrorScope: box, chartLayer: layer, backdropLayer: back });
  const mirror = box && createMirror(box, core);
  const raf = (cb: () => void) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16));
  const widthNow = () => options.width ?? (canvas.parentElement?.clientWidth || canvas.clientWidth || 720);

  let dead = false;
  let queued = false;
  const draw = () => {
    queued = false;
    if (dead) return;
    const scene = core.layout(widthNow());
    host.setScene(scene);
    mirror?.setScene(scene);
  };
  const schedule = () => { if (!queued && !dead) { queued = true; raf(draw); } };
  const unsub = core.onChange(schedule); // Core calls it synchronously: one layout per frame
  const ro = options.width === undefined && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : undefined;
  ro?.observe(canvas.parentElement ?? canvas);
  let placed = '';
  const follow = () => { // the mirror sits where the canvas is, scrolled with the scene
    if (dead || !(box || layer || back)) return;
    const at = { left: `${canvas.offsetLeft}px`, top: `${canvas.offsetTop}px`, width: canvas.style.width, height: canvas.style.height };
    const key = JSON.stringify(at);
    if (key !== placed) { placed = key; if (box) Object.assign(box.style, at); for (const l of [layer, back]) if (l) Object.assign(l.style, { left: at.left, top: at.top }); }
    mirror?.setScroll(host.stats().scrollY);
    raf(follow);
  };
  follow();

  let run: AbortController | undefined;
  const ui: Mounted = {
    async stream(src) {
      run?.abort();
      const mine = (run = new AbortController());
      core.reset();
      for await (const t of texts(src, mine.signal)) {
        if (mine.signal.aborted) return;
        core.push(t);
      }
      if (mine.signal.aborted) return;
      core.end();
      draw();
    },
    feed: (t) => core.push(t),
    end() { core.end(); draw(); },
    reset: (t) => core.reset(t),
    applyPatch: (c, done) => core.applyPatch(c, done),
    async setKit(k) {
      const next = await loadKit(rive, await source(k));
      if (dead) return next.dispose();
      const old: LoadedKit = kit;
      kit = next;
      host.setKit(next); // after this no instance refers to the old kit
      core.setKit(next.kit);
      draw();
      old.dispose();
    },
    core,
    host,
    destroy() {
      if (dead) return;
      dead = true;
      run?.abort();
      unsub();
      ro?.disconnect();
      mirror?.destroy();
      box?.remove();
      layer?.remove();
      back?.remove();
      host.destroy();
      kit.dispose();
      signal?.removeEventListener('abort', ui.destroy);
    },
  };
  if (signal?.aborted) ui.destroy();
  else signal?.addEventListener('abort', ui.destroy, { once: true });
  return ui;
}

// <openui-rive kit="blueprint" src="/answer.txt" wasm-url="…">: events `action` and `error` (detail), `ui`, `stream()`.
function defineElement() {
  class OpenUIRive extends HTMLElement {
    static observedAttributes = ['kit', 'src'];
    ui?: Promise<Mounted>;
    #fail = (e: unknown) => void this.dispatchEvent(new CustomEvent('error', { detail: e }));
    connectedCallback() {
      if (getComputedStyle(this).display === 'inline') this.style.display = 'block'; // inline has clientWidth 0 (scene stuck at canvas 300 px); the user's CSS display wins
      const canvas = this.ownerDocument.createElement('canvas');
      this.append(canvas);
      const ui = (this.ui = mount(canvas, {
        kit: this.getAttribute('kit') ?? undefined,
        wasmUrl: this.getAttribute('wasm-url') ?? undefined,
        onAction: (detail) => this.dispatchEvent(new CustomEvent('action', { detail })),
      }));
      ui.then(() => { if (this.ui === ui) void this.#load(); }, this.#fail); // disconnected meanwhile: nothing to load into
    }
    disconnectedCallback() {
      void this.ui?.then((u) => u.destroy(), () => {});
      this.ui = undefined;
      this.replaceChildren();
    }
    attributeChangedCallback(name: string) {
      if (!this.ui) return; // before connect: connectedCallback reads the attributes
      if (name === 'src') return void this.#load();
      void this.ui.then((u) => u.setKit(this.getAttribute('kit') ?? 'blueprint')).catch(this.#fail);
    }
    async #load() {
      const src = this.getAttribute('src');
      const ui = this.ui;
      if (!src || !ui) return;
      try {
        const r = await fetch(src);
        if (!r.ok) throw new Error(`${src}: ${r.status}`);
        if (this.getAttribute('src') === src && this.ui === ui) await (await ui).stream(r); // a newer src took over meanwhile: this one is dropped
      } catch (e) {
        this.#fail(e);
      }
    }
    async stream(src: StreamSource) {
      await (await this.ui!).stream(src);
    }
  }
  customElements.define('openui-rive', OpenUIRive);
}
if (typeof customElements !== 'undefined' && typeof HTMLElement !== 'undefined' && !customElements.get('openui-rive')) defineElement();

import type { HostEvent, Scene, SceneNode } from '../../../contracts';
import { diffScene } from '../host/diff';
import { ariaOf, SLIDER_STEP } from './aria';

export interface MirrorOptions {
  dispatch(e: HostEvent): void;
  focusedKey(): string | null;
}

export interface Mirror {
  /** Diff by key: new interactive nodes get an element, gone ones lose it, kept ones are updated in place. */
  setScene(scene: Scene): void;
  /** Host scroll offset in scene px (`host.stats().scrollY`): the layer moves up by it, so elements stay on their drawn nodes. */
  setScroll(y: number): void;
  /** Move DOM focus to `focusedKey()` (done by `setScene`; call again after Core changes focus on its own). */
  syncFocus(): void;
  destroy(): void;
}

const HIDDEN = 'position:absolute;left:0;top:0;margin:0;padding:0;overflow:visible;opacity:0;pointer-events:none';

/**
 * Invisible DOM layer over the canvas (SPEC §6.2, AC-18): one element per node with a `role`, in scene order,
 * placed at the node's rect (for screen magnifiers). Tab, Enter/Space, arrows and focus go to `dispatch`.
 * An element lives as long as its key does; `container` should be positioned over the canvas.
 */
export function createMirror(container: HTMLElement, { dispatch, focusedKey }: MirrorOptions): Mirror {
  const root = container.ownerDocument.createElement('div');
  root.setAttribute('style', HIDDEN);
  root.dataset.testid = 'dom-mirror';
  container.append(root);
  const els = new Map<string, HTMLElement>();
  let prev = new Map<string, SceneNode>();
  let nodes: SceneNode[] = [];
  let size = '';
  let scrollY = 0;
  // Tab onto an element the canvas clips makes Chrome scroll the page to centre it; the host scrolls the scene instead.
  // Remember the page scroll at the Tab keydown (before focus moves) and put it back when the mirror takes focus.
  const doc = container.ownerDocument;
  const win = doc.defaultView!;
  // The memory goes after a moment: focus that comes later by other means (script, assistive tech) is not a Tab.
  // Until then it stays: Tab from an Input's text field first puts focus on the node's own mirror element (by
  // script) and only then moves on to the next one, and it is that second focus that scrolls the page.
  // `seen`: the canvas was at least partly in the window at the keydown. Judged later it is always true: Chrome has
  // by then scrolled the focused element into view.
  let page: { x: number; y: number; seen: boolean } | null = null;
  let forget: ReturnType<typeof setTimeout> | undefined;
  const onTab = (e: KeyboardEvent) => {
    const r = container.getBoundingClientRect();
    page = e.key === 'Tab'
      ? { x: win.scrollX, y: win.scrollY, seen: r.bottom > 0 && r.top < win.innerHeight && r.right > 0 && r.left < win.innerWidth }
      : null;
    clearTimeout(forget);
    forget = setTimeout(() => { page = null; }, 100);
  };
  doc.addEventListener('keydown', onTab, true);
  const style = () => root.setAttribute('style', `${HIDDEN};${size};transform:translateY(${-scrollY}px)`);

  const nodeOf = (k: string) => prev.get(k);
  // An open Modal is a Scrim with a role: focus stays on the nodes drawn above it (its sheet, menus), Tab wraps there.
  let trapZ: number | null = null;
  const trapped = (n: SceneNode) => trapZ === null || n.z > trapZ;
  const focusable = () => nodes.filter((n) => els.has(n.key) && nodeOf(n.key)?.props.disabled !== true && trapped(n)).map((n) => n.key);

  function create(n: SceneNode): HTMLElement {
    const el = root.ownerDocument.createElement(ariaOf(n)!.tag);
    el.dataset.key = n.key;
    el.style.position = 'absolute';
    el.style.margin = '0';
    el.style.padding = '0';
    el.style.border = '0';
    el.tabIndex = 0;
    el.onfocus = () => {
      // Keep the page still only while the canvas was at least partly in the window at the Tab; else let it come into view.
      if (page?.seen && (win.scrollX !== page.x || win.scrollY !== page.y)) win.scrollTo(page.x, page.y);
      else if (page && !page.seen) container.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (focusedKey() !== el.dataset.key) dispatch({ type: 'focus', key: el.dataset.key! });
    };
    // Focus moving to another element of the same node (an Input's host text field has its `data-key`) is no blur.
    el.onblur = (e) => {
      if ((e.relatedTarget as HTMLElement | null)?.dataset?.key !== el.dataset.key) dispatch({ type: 'blur', key: el.dataset.key! });
    };
    el.onclick = () => { const k = el.dataset.key!; if (nodeOf(k)?.props.disabled !== true) dispatch({ type: 'click', key: k }); };
    el.onkeydown = (e) => {
      const k = el.dataset.key!;
      if (e.key === 'Escape') { dispatch({ type: 'dismiss' }); return; }
      if (e.key === 'Tab' && trapZ !== null) {
        const ks = focusable();
        const to = ks[e.shiftKey ? (ks.indexOf(k) <= 0 ? ks.length - 1 : -1) : ks.indexOf(k) < ks.length - 1 && ks.includes(k) ? -1 : 0];
        if (to !== undefined) { e.preventDefault(); els.get(to)?.focus(); }
        return;
      }
      const n = nodeOf(k);
      if (!n || e.ctrlKey || e.metaKey) return;
      // WAI-ARIA combobox: Down/Up (also Alt+Down) opens the list, as Enter does; focus stays on the combobox.
      if (n.role === 'select' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); el.click(); return; }
      if (e.altKey) return;
      const next = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
      if (n.role === 'slider' && next) {
        e.preventDefault();
        const v = Math.min(1, Math.max(0, (Number(n.props.value) || 0) + next * SLIDER_STEP));
        dispatch({ type: 'change', key: k, value: Math.round(v * 1e6) / 1e6 });
      } else if (next && n.role !== 'input') {
        e.preventDefault();
        const ks = focusable();
        els.get(ks[(ks.indexOf(k) + next + ks.length) % ks.length]!)?.focus();
      } else if ((e.key === 'Enter' || e.key === ' ') && el.localName !== 'button' && n.role !== 'input' && n.role !== 'slider') {
        e.preventDefault(); // a <button> clicks itself; the option div does it here
        el.click();
      }
    };
    return el;
  }

  function apply(el: HTMLElement, n: SceneNode) {
    const a = ariaOf(n)!;
    el.setAttribute('role', a.role);
    for (const [k, v] of Object.entries(a.attrs)) el.setAttribute(k, v);
    if (!('aria-disabled' in a.attrs)) el.removeAttribute('aria-disabled');
    if (n.role === 'input') el.textContent = String(n.props.text ?? ''); // a textbox's value for screen readers
    const { x, y, w, h } = n.rect;
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  }

  function syncFocus() {
    const k = focusedKey();
    const el = k === null ? undefined : els.get(k);
    const active = el?.ownerDocument.activeElement;
    // Never steal focus from something outside the mirror (an overlay editor, the page's own controls).
    if (el && active !== el && (!active || active === el.ownerDocument.body || root.contains(active))) el.focus();
  }

  return {
    setScene(scene) {
      const d = diffScene(prev, scene);
      for (const k of d.exit) { els.get(k)?.remove(); els.delete(k); }
      // diffScene ignores `label`: re-apply aria to kept nodes whose label moved.
      const relabeled = scene.nodes.filter((n) => prev.has(n.key) && prev.get(n.key)!.label !== n.label);
      for (const n of [...d.enter, ...d.update.map((u) => u.node), ...relabeled]) {
        if (!ariaOf(n)) { els.get(n.key)?.remove(); els.delete(n.key); continue; }
        let el = els.get(n.key);
        if (el && el.tagName.toLowerCase() !== ariaOf(n)!.tag) { el.remove(); el = undefined; } // role changed while streaming
        if (!el) { el = create(n); els.set(n.key, el); }
        apply(el, n);
      }
      prev = new Map(scene.nodes.map((n) => [n.key, n]));
      nodes = scene.nodes;
      // Scene order: place each element after the previous one; elements already in place are not touched.
      let at: ChildNode | null = root.firstChild;
      for (const n of scene.nodes) {
        const el = els.get(n.key);
        if (!el) continue;
        if (el === at) at = el.nextSibling;
        else root.insertBefore(el, at);
      }
      trapZ = scene.nodes.filter((n) => n.primitive === 'Scrim' && n.role).reduce<number | null>((m, n) => Math.max(m ?? n.z, n.z), null);
      for (const n of scene.nodes) { const el = els.get(n.key); if (el) el.tabIndex = trapped(n) ? 0 : -1; }
      size = `width:${scene.width}px;height:${scene.height}px`;
      style();
      syncFocus();
    },
    setScroll(y) { if (y !== scrollY) { scrollY = y; style(); } },
    syncFocus,
    destroy() { clearTimeout(forget); doc.removeEventListener('keydown', onTab, true); root.remove(); els.clear(); },
  };
}

// Hidden DOM <input> for text entry (SPEC §3.2 item 5, §6.2): the browser edits (typing, paste, arrows, IME, mobile
// keyboard), every change goes to Core as `HostEvent.input` {value, caret, selectionEnd}, Enter as `HostEvent.submit`, and Rive draws
// `text` and the caret from the VM (the host turns `caret` into `caretX`, host/index.ts). One element for the host's lifetime, rebound to whichever Input has focus: redraws
// never recreate it.
import type { HostEvent, Rect, SceneNode } from '../../../contracts';

export interface TextField {
  /** Bind to the focused Input `node` (null: unbind) and place the element over `at` (viewport CSS px). */
  sync(node: SceneNode | null, at: Rect | null): void;
  /** Select the word around character `index` of the bound field (double click); false when nothing is bound. */
  selectWord(index: number): boolean;
  destroy(): void;
}

// ponytail: Core masks a password Input's text with bullets (forms.ts) and the scene has no secret flag, so a masked
// echo is matched by length. Real value or flag from Core = contract change (a `decision`), not done.
const echoes = (text: string, sent: string) => text === sent || (text.length === sent.length && /^•+$/.test(text));

export function createTextField(doc: Document, dispatch: (e: HostEvent) => void, focusedKey: () => string | null, scope: ParentNode = doc): TextField {
  let el: HTMLInputElement | null = null; // created on the first bind
  let key: string | null = null;
  let sent: { value: string; caret: number; selectionEnd?: number } = { value: '', caret: 0 };
  let pending: string[] = []; // values sent to Core that no scene has shown yet
  let seen = ''; // the bound node's text in the last scene
  let composing = false;
  let passing = false; // Tab is handing focus to the node's mirror element

  // The node's mirror element took focus while the field is bound (assistive tech, a script). For Core it is the same
  // node, so no event follows and nothing would bring the field back: typing and Enter would go nowhere. Take focus
  // back, except on the Tab pass below. An <input> is never a mirror element (mirror/aria.ts): it is this field or
  // another host's with the same key, and two fields taking focus from each other would never stop.
  const back = (e: Event) => {
    const t = e.target as HTMLElement;
    if (passing || key === null || t.localName === 'input') return;
    if (t.dataset?.key === key) el!.focus({ preventScroll: true });
  };

  // `input` and `selectionchange` both land here; one event per real change of value or caret.
  const send = () => {
    if (!el || key === null || doc.activeElement !== el) return;
    const value = el.value;
    const caret = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? caret;
    const selectionEnd = end === caret ? undefined : end; // a collapsed selection is just the caret
    if (value === sent.value && caret === sent.caret && selectionEnd === sent.selectionEnd) return;
    if (value !== sent.value) pending.push(value);
    sent = { value, caret, selectionEnd };
    dispatch({ type: 'input', key, value, caret, ...(selectionEnd !== undefined && { selectionEnd }) });
  };

  // Core's text, caret and selection into the field, as already sent.
  function write(text: string, node: SceneNode) {
    const at = (v: unknown) => Math.min(Math.max(Number(v) || 0, 0), text.length);
    const caret = at(node.props.caret);
    const selectionEnd = node.props.selectionEnd === undefined || at(node.props.selectionEnd) === caret ? undefined : at(node.props.selectionEnd);
    sent = { value: text, caret, selectionEnd };
    seen = text;
    pending = [];
    el!.value = text;
    el!.setSelectionRange(Math.min(caret, selectionEnd ?? caret), Math.max(caret, selectionEnd ?? caret));
  }

  function make() {
    const i = doc.createElement('input');
    i.type = 'text';
    i.dataset.testid = 'host-text-input';
    // Invisible but laid out at the field: the IME window and the mobile keyboard follow it. The canvas keeps the pointer.
    // 16px: iOS does not zoom into it.
    i.setAttribute('style', 'position:fixed;margin:0;padding:0;border:0;opacity:0;pointer-events:none;font-size:16px');
    // Nothing of the browser's own may show over the canvas or keep what is typed: no autofill list, no form history
    // (a password Input is a text field here too), no spell check (its marks are invisible, and it can send the text out).
    i.autocomplete = 'off';
    i.spellcheck = false;
    i.addEventListener('input', send);
    i.addEventListener('compositionstart', () => { composing = true; });
    i.addEventListener('compositionend', () => { composing = false; });
    i.addEventListener('keydown', (e) => {
      if (key === null) return;
      if (e.key === 'Escape') { dispatch({ type: 'dismiss' }); return; }
      // Enter sends the form: Core finds it from the Input's key and does nothing outside a form. Not Shift+Enter, not
      // the Enter that commits an IME composition (keyCode 229: Safari sends it after `compositionend`), and once per
      // press: a held key would send the form on every auto-repeat. Ctrl+Enter and Cmd+Enter send it too.
      if (e.key === 'Enter') {
        if (!e.shiftKey && !e.repeat && !e.isComposing && !composing && e.keyCode !== 229) dispatch({ type: 'submit', key });
        return;
      }
      // Tab goes on from the Input's place in the DOM mirror: focus moves to the node's element there (same `data-key`,
      // no blur either way) and the browser's Tab moves on from it.
      if (e.key !== 'Tab') return;
      passing = true;
      const mirror = [...scope.querySelectorAll<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)].find((x) => x !== i);
      mirror?.focus();
      passing = false;
      // The page may prevent the Tab (a focus trap, a key handler): the browser then stays on the mirror element and
      // the field is dead. The page's listeners run after this one, so look once they are done.
      if (mirror) setTimeout(() => { if (e.defaultPrevented && key !== null && doc.activeElement === mirror) i.focus({ preventScroll: true }); });
    });
    // Focus left the field for something else (a click outside the canvas, Tab with no mirror). The host's own focus
    // moves change Core first, a window switch keeps activeElement, and the node's mirror element is the same node.
    i.addEventListener('blur', (e) => {
      if (passing || key === null || doc.activeElement === i || focusedKey() !== key) return;
      // The node's own mirror element is the same node. Another host's field with the same key is not: Core never
      // hears that host's focus. (In a shadow root relatedTarget is the shadow host: the Tab pass is skipped above.)
      const to = e.relatedTarget as HTMLElement | null;
      if (to?.dataset?.key !== key || to.localName === 'input') dispatch({ type: 'blur', key });
    });
    doc.addEventListener('selectionchange', send);
    scope.addEventListener('focusin', back);
    doc.body.append(i);
    return i;
  }

  return {
    sync(node, at) {
      if (!node) {
        if (key === null) return;
        key = null;
        delete el!.dataset.key;
        if (doc.activeElement === el) el!.blur();
        el!.hidden = true; // out of the Tab order and the accessibility tree until the next bind; the value stays
        return;
      }
      el ??= make();
      if (at) Object.assign(el.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` });
      const text = String(node.props.text ?? '');
      if (node.key === key) {
        // While bound the element owns value and caret. Scenes echo what it sent (maybe several sends late); any other
        // new text is Core's own change (a reset, a patch) and replaces the field, unless an IME is composing.
        if (text === seen) return;
        // A value sent twice is ambiguous: take the latest (a stale scene is replaced by the next one).
        const echo = pending.findLastIndex((v) => echoes(text, v));
        if (echo >= 0) pending = pending.slice(echo + 1);
        else if (composing) return; // taken once the IME is done
        else if (!echoes(text, el.value)) return write(text, node);
        seen = text;
        return;
      }
      key = node.key;
      el.dataset.key = key; // the node's element, like its DOM mirror element
      // ponytail: a password Input's scene text is bullets, so refocusing a typed password restarts from bullets;
      // the fix needs the real value from Core (contract change, see the note on `echoes`).
      el.setAttribute('aria-label', node.label ?? String(node.props.label ?? node.props.placeholder ?? ''));
      el.hidden = false;
      composing = false;
      el.focus({ preventScroll: true });
      write(text, node);
    },
    selectWord(index) {
      if (!el || key === null) return false;
      const v = el.value;
      const word = /[\p{L}\p{N}_]/u;
      let a = Math.min(Math.max(index, 0), v.length);
      let b = a;
      while (a > 0 && word.test(v.charAt(a - 1))) a--;
      while (b < v.length && word.test(v.charAt(b))) b++;
      if (a === b) return true; // between non-word characters: nothing to select
      el.setSelectionRange(a, b);
      send();
      return true;
    },
    destroy() {
      if (el) doc.removeEventListener('selectionchange', send);
      if (el) scope.removeEventListener('focusin', back);
      el?.remove();
      el = null;
      key = null;
      composing = false;
    },
  };
}

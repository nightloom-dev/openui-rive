// The ".riv Components" shelf (UPGRADE_PLAN 4.6.1, WP-4 p.4): a card per component shows the view-model schema read
// from the .riv and the signature Core adds to LibrarySpec; a dropped .riv becomes one more card.
import type { CustomComponentSpec } from '../src/contracts';
import { createCore } from '../src/index';

/** The line Core puts into LibrarySpec (and so into the system prompt) for `spec`. */
export const signatureOf = (spec: CustomComponentSpec): string =>
  createCore().registerCustomComponents([spec]).components[spec.name]?.signature ?? '';

/** View-model properties, one per line: `value: number (bindable) = 0`. */
export const schemaText = (spec: CustomComponentSpec): string =>
  spec.props.map((p) => `${p.name}: ${p.type === 'enum' ? (p.enumValues ?? []).join(' | ') : p.type}${p.bindable ? ' (bindable)' : ''}${p.defaultValue !== undefined ? ` = ${JSON.stringify(p.defaultValue)}` : ''}`).join('\n');

/** Toast for a dropped .riv: how many components joined LibrarySpec; no .metrics.json is said out loud (Custom keeps its aspectRatio). */
export const dropToast = (specs: CustomComponentSpec[], withMetrics: boolean): string =>
  `+${specs.length} component${specs.length === 1 ? '' : 's'} in LibrarySpec: ${specs.map((s) => s.name).join(', ')}`
  + (withMetrics ? '' : ' · using base metrics; drop .metrics.json for custom font');

/** The first file of `files` by extension. */
export const pick = (files: File[], ext: string): File | undefined => files.find((f) => f.name.endsWith(ext));

export interface Shelf {
  el: HTMLElement;
  /** Adds a card (same name: replaced). */
  add(spec: CustomComponentSpec): void;
}

/** `onPick`: a card was clicked; `onDrop`: files landed on the drop zone. The cards and the zone share one row; the info
 *  panel under them shows the picked card in two columns: its view model, its LibrarySpec line. */
export function createShelf(specs: CustomComponentSpec[], onPick: (spec: CustomComponentSpec) => void, onDrop: (files: File[]) => void): Shelf {
  const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, testid: string, className: string, text = '') => {
    const e = document.createElement(tag);
    Object.assign(e, { className, textContent: text });
    e.dataset.testid = testid;
    return e;
  };
  const el = mk('section', 'shelf', 'shelf');
  const cards = mk('div', 'shelf-cards', 'cards');
  const zone = mk('div', 'riv-drop', 'drop', 'Drop any .riv');
  const vm = mk('pre', 'shelf-vm', '');
  const sig = mk('pre', 'shelf-sig', '');
  const info = mk('div', 'shelf-info', 'info');
  info.append(vm, sig);
  info.hidden = true;
  zone.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
  zone.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); onDrop([...(e.dataTransfer?.files ?? [])]); }); // not the window's kit drop
  const row = document.createElement('div');
  row.className = 'row';
  row.append(mk('h2', 'shelf-title', '', '.riv Components'), cards, zone);
  el.append(row, info);
  const title = (text: string) => Object.assign(document.createElement('b'), { textContent: text });
  const add = (spec: CustomComponentSpec) => {
    const b = mk('button', `shelf-card-${spec.name}`, 'btn card', `${spec.name}.riv`);
    b.title = spec.description ?? '';
    b.onclick = () => {
      info.hidden = false;
      vm.replaceChildren(title(`${spec.name}.riv · view model`), `\n${schemaText(spec) || '(no properties)'}`);
      sig.replaceChildren(title('LibrarySpec'), `\n${signatureOf(spec)}`);
      onPick(spec);
    };
    cards.querySelector(`[data-testid="${b.dataset.testid}"]`)?.remove();
    cards.append(b);
  };
  specs.forEach(add);
  return { el, add };
}

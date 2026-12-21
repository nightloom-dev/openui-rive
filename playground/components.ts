// The demo .riv components of kits/components (UPGRADE_PLAN 4.3.4): their sidecar specs for Core and the host's registry.
import type { RiveCanvas } from '@rive-app/webgl2-advanced';
import type { CustomComponentSpec } from '../src/contracts';
import { CustomRegistry } from '../src/modules/web';
import { COMPONENT_NAMES } from './components-list';

const sidecars = import.meta.glob<CustomComponentSpec>('../kits/components/*.openui.json', { import: 'default', eager: true });
const rivs = import.meta.glob<string>('../kits/components/*.riv', { query: '?url', import: 'default', eager: true });

/** The replayed demo components: the shelf's cards, Core's custom components and the host's registry. */
export const COMPONENT_SPECS: CustomComponentSpec[] = COMPONENT_NAMES.map((n) => sidecars[`../kits/components/${n}.openui.json`]!);

/** A host registry with the .riv files of `COMPONENT_SPECS` loaded by `rt`. */
export async function loadComponents(rt: RiveCanvas): Promise<CustomRegistry> {
  const registry = new CustomRegistry();
  for (const spec of COMPONENT_SPECS) {
    const bytes = new Uint8Array(await (await fetch(rivs[`../kits/components/${spec.name}.riv`]!)).arrayBuffer());
    registry.add(await rt.load(bytes), { name: spec.artboard, sidecar: spec });
  }
  return registry;
}

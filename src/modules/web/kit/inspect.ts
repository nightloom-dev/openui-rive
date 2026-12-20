// .riv inspector (UPGRADE_PLAN §4.3.1, ADR-0013): artboards + default view model -> CustomComponentSpec, plus the
// host's registry of custom files by component name.
import type { DataType, File } from '@rive-app/webgl2-advanced';
import type { CustomComponentProp, CustomComponentSpec } from '../../../contracts';

export interface InspectOptions {
  /** Inspect this artboard only (else every artboard with a view model). */
  name?: string;
  /** `*.openui.json` next to the .riv, in the contract's form: texts, `bindable` and `defaultValue` per prop name. */
  sidecar?: Partial<CustomComponentSpec>;
}

const BINDABLE = new Set(['value', 'checked', 'selected', 'rating', 'progress']);
const TYPES: Partial<Record<DataType, CustomComponentProp['type']>> = {
  string: 'string', number: 'number', integer: 'number', boolean: 'boolean', enumType: 'enum', trigger: 'trigger', image: 'image',
};

/** One spec per artboard that has a view model (all of them, or `options.name`). No view model anywhere: throws. */
export function inspectRivComponent(file: File, options: InspectOptions = {}): CustomComponentSpec[] {
  const specs: CustomComponentSpec[] = [];
  const enums = new Map(file.enums().map((e) => [e.name, e.values]));
  const side = options.sidecar;
  const marks = new Map((side?.props ?? []).map((p) => [p.name, p]));
  for (let i = 0; i < file.artboardCount(); i++) {
    const ab = file.artboardByIndex(i);
    try {
      if (options.name && ab.name !== options.name) continue;
      let vm;
      try { vm = file.defaultArtboardViewModel(ab); } catch { vm = null; }
      if (!vm) continue;
      let doc: string | undefined;
      const props: CustomComponentProp[] = [];
      for (const p of vm.getProperties()) {
        if (p.name === '_doc' && p.type === ('string' as DataType)) {
          const inst = vm.defaultInstance();
          const v = inst.string('_doc').value;
          inst.unref();
          if (v) doc = v;
          continue;
        }
        const type = TYPES[p.type];
        if (!type) continue; // color, list, nested view models: not props of the language
        const mark = marks.get(p.name);
        const prop: CustomComponentProp = { name: p.name, type };
        if (type === 'enum') prop.enumValues = enums.get(p.enumName ?? '') ?? [];
        if (type !== 'trigger' && (BINDABLE.has(p.name) || mark?.bindable)) prop.bindable = true;
        if (mark?.description) prop.description = mark.description;
        if (mark?.defaultValue !== undefined) prop.defaultValue = mark.defaultValue;
        props.push(prop);
      }
      const spec: CustomComponentSpec = { name: side?.name ?? ab.name, artboard: ab.name, props };
      const description = side?.description ?? doc;
      if (description) spec.description = description;
      const sized = ab.width > 0 && ab.height > 0;
      const aspectRatio = side?.aspectRatio ?? (sized ? ab.width / ab.height : undefined);
      const defaultHeight = side?.defaultHeight ?? (sized ? ab.height : undefined);
      if (aspectRatio !== undefined) spec.aspectRatio = aspectRatio;
      if (defaultHeight !== undefined) spec.defaultHeight = defaultHeight;
      const events = side?.events ?? props.filter((p) => p.type === 'trigger').map((p) => p.name);
      if (events.length) spec.events = events;
      specs.push(spec);
    } finally {
      ab.delete();
    }
  }
  if (specs.length === 0) throw new Error(`inspectRivComponent: no artboard${options.name ? ` "${options.name}"` : ''} with a default view model in this .riv`);
  return specs;
}

/** Custom .riv files of the host by component name. */
export class CustomRegistry {
  private readonly items = new Map<string, { file: File; spec: CustomComponentSpec }>();

  /** Inspects `file` and registers every spec found (same name: replaced). Returns the specs. */
  add(file: File, options?: InspectOptions): CustomComponentSpec[] {
    const specs = inspectRivComponent(file, options);
    for (const spec of specs) this.items.set(spec.name, { file, spec });
    return specs;
  }

  get(name: string): { file: File; spec: CustomComponentSpec } | undefined {
    return this.items.get(name);
  }

  specs(): CustomComponentSpec[] {
    return [...this.items.values()].map((i) => i.spec);
  }
}

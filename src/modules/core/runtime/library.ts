// Library-подобный объект из JSON-спеки без zod и React (docs/modules/lang-core-probe.md).
import { markReactive, type Library, type LibraryJSONSchema } from '@openuidev/lang-core';
import type { CustomComponentSpec, LibrarySpec } from '../../../contracts/index.js';

export function makeLibrary(spec: LibrarySpec, functions: Record<string, (...args: unknown[]) => unknown> = {}): Library {
  const defs = spec.schema.$defs ?? {};
  const components = Object.fromEntries(
    Object.entries(spec.components).map(([name, { signature }]) => {
      // В JSON Schema маркера reactive нет: bindable-props берём из signature.
      const bindable = new Set([...signature.matchAll(/(\w+)\??: \$binding</g)].map((m) => m[1]));
      const shape = Object.fromEntries(
        Object.keys(defs[name]?.properties ?? {}).map((key) => {
          const marker = {};
          if (bindable.has(key)) markReactive(marker);
          return [key, marker];
        }),
      );
      return [name, { props: { shape } }];
    }),
  );
  // lang-core зовёт fn(именованные args); у нас позиционные, порядок — по schema.functions[имя].params.properties.
  const decl = spec.schema.functions ?? {};
  const fns = Object.fromEntries(
    Object.entries(functions).map(([name, fn]) => {
      const order = Object.keys(decl[name]?.params.properties ?? {});
      return [name, { fn: (args: Record<string, unknown>) => fn(...order.map((k) => args[k])) }];
    }),
  );
  // Library собирается без zod: runtime читает только root, toJSONSchema, components и functions, остальное не заполняем.
  return { root: spec.root, components, functions: fns, toJSONSchema: (): LibraryJSONSchema => spec.schema } as unknown as Library;
}

const NAME = /^[A-Z][A-Za-z0-9]*$/;
const PROP = /^(?!__proto__$)[a-zA-Z_][A-Za-z0-9_]*$/;
// Имена lang-core, которые парсер принимает за функцию/действие/запрос, а не за компонент (BUILTIN_CALLS и RESERVED_CALLS в
// node_modules/@openuidev/lang-core/dist/validation-*.mjs; пакет их не экспортирует). Компонент с таким именем молча не рисуется.
export const RESERVED = new Set(['Abs', 'Avg', 'Ceil', 'Count', 'Each', 'Filter', 'First', 'Floor', 'Last', 'Max', 'Min', 'Round', 'Sort', 'Sum', 'OpenUrl', 'Reset', 'Run', 'Set', 'ToAssistant', 'Action', 'Query', 'Mutation']);
const ENUM = /^[A-Za-z0-9_. -]{1,40}$/;
const TYPES = ['string', 'number', 'boolean', 'enum', 'trigger', 'image'];
const TS: Record<string, string> = { string: 'string', number: 'number', boolean: 'boolean', image: 'string' };

/** Имена свойств-действий компонента: trigger-свойства и events. */
export const actionNames = (c: CustomComponentSpec): string[] => [...c.props.filter((p) => p.type === 'trigger').map((p) => p.name), ...(c.events ?? [])];

/**
 * База + компоненты из .riv: `$defs`, `signature`, `description`. База не мутируется. Спеки приходят из файлов пользователя:
 * неверное имя/тип — `Error` (граница доверия), библиотека не меняется.
 */
export function extendLibrarySpec(base: LibrarySpec, customs: CustomComponentSpec[]): LibrarySpec {
  const out = structuredClone(base) as LibrarySpec & { componentGroups?: { name: string; components: string[]; notes?: string[] }[] };
  const defs = (out.schema.$defs ??= {});
  const props = (out.schema.properties ??= {});
  const names: string[] = [];
  for (const c of customs) {
    const bad = (m: string) => new Error(`customComponent ${JSON.stringify(c?.name)}: ${m}`);
    if (typeof c?.name !== 'string' || !NAME.test(c.name)) throw bad('name must match /^[A-Z][A-Za-z0-9]*$/');
    if (Object.hasOwn(base.components, c.name) || Object.hasOwn(base.schema.$defs ?? {}, c.name) || RESERVED.has(c.name)) throw bad('name is a built-in component or reserved');
    if (names.includes(c.name)) throw bad('duplicate component name');
    if (typeof c.artboard !== 'string' || !c.artboard) throw bad('artboard is required');
    for (const [k, v] of [['aspectRatio', c.aspectRatio], ['defaultHeight', c.defaultHeight]] as const) {
      if (v !== undefined && !(Number.isFinite(v) && v > 0)) throw bad(`${k} must be a positive number`);
    }
    if (!Array.isArray(c.props)) throw bad('props must be an array');
    if (c.events !== undefined && !Array.isArray(c.events)) throw bad('events must be an array');
    if (c.description !== undefined && typeof c.description !== 'string') throw bad('description must be a string');
    const seen = new Set<string>();
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    const args: string[] = [];
    const doc: string[] = [];
    for (const p of c.props) {
      if (typeof p?.name !== 'string' || !PROP.test(p.name)) throw bad(`prop name ${JSON.stringify(p?.name)} must match /^[a-zA-Z_][A-Za-z0-9_]*$/`);
      if (seen.has(p.name)) throw bad(`duplicate prop ${p.name}`);
      seen.add(p.name);
      if (!TYPES.includes(p.type)) throw bad(`prop ${p.name}: unknown type ${JSON.stringify(p.type)}`);
      if (p.type === 'enum' && !(Array.isArray(p.enumValues) && p.enumValues.length && p.enumValues.every((v) => typeof v === 'string' && ENUM.test(v)))) throw bad(`prop ${p.name}: enum needs non-empty enumValues matching /^[A-Za-z0-9_. -]{1,40}$/`);
      if (p.type === 'trigger') { properties[p.name] = { $ref: '#/$defs/ActionExpression' }; args.push(`${p.name}?: ActionExpression`); doc.push(`${p.name} (action)`); continue; }
      const t = p.type === 'enum' ? p.enumValues!.map((v) => JSON.stringify(v)).join(' | ') : TS[p.type]!;
      properties[p.name] = p.type === 'enum' ? { type: 'string', enum: p.enumValues } : { type: p.type === 'image' ? 'string' : p.type };
      const req = p.bindable === true && p.defaultValue === undefined;
      if (req) required.push(p.name);
      args.push(`${p.name}${req ? '' : '?'}: ${p.bindable ? `$binding<${t}>` : t}`);
      doc.push(`${p.name} (${p.type === 'enum' ? p.enumValues!.join('|') : p.type === 'image' ? 'image URL' : p.type})`);
    }
    for (const e of c.events ?? []) {
      if (typeof e !== 'string' || !PROP.test(e)) throw bad(`event name ${JSON.stringify(e)} must match /^[a-zA-Z_][A-Za-z0-9_]*$/`);
      if (seen.has(e)) throw bad(`duplicate prop ${e}`);
      seen.add(e);
      properties[e] = { $ref: '#/$defs/ActionExpression' };
      args.push(`${e}?: ActionExpression`);
      doc.push(`${e} (action)`);
    }
    // описание — одна строка до 200 символов: из .riv оно идёт в системный промпт, перевод строки открыл бы там новый раздел
    // eslint-disable-next-line no-control-regex -- управляющие символы здесь и вырезаются
    const description = c.description?.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) ?? `Custom interactive component. Props: ${doc.join(', ')}.`;
    defs[c.name] = { type: 'object', properties, required, additionalProperties: false, description };
    props[c.name] = { $ref: `#/$defs/${c.name}` };
    out.components[c.name] = { signature: `${c.name}(${args.join(', ')})`, description };
    names.push(c.name);
  }
  if (names.length && out.componentGroups) out.componentGroups.push({ name: 'Custom', components: names });
  return out;
}

// Library-подобный объект из JSON-спеки без zod и React (docs/modules/lang-core-probe.md).
import { markReactive, type Library, type LibraryJSONSchema } from '@openuidev/lang-core';
import type { LibrarySpec } from '../../../contracts/index.js';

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

# Проба lang-core 1.3 (AC-0.2, черновик для contracts/lang-core.md)

Всё ниже проверено `tests/core/probe-lang-core.test.ts`. Эталон — клон thesysdev/openui, коммит в
`tests/conformance/fixtures/SOURCE.md`. Не проверено помечено «?».

## Ответы
- **Framework-free runtime есть.** `@openuidev/lang-core/runtime` экспортирует `createRendererRuntime`, `reactive`,
  `rendersSame`, `createFieldValidator`; основной вход — `createParser/createStreamingParser`, `createStore`,
  `evaluate`, `evaluateRoot`, `resolveStateField`, `createQueryManager`, `mergeStatements`, `jsonToOpenUI`,
  `markReactive`, `tokenize/split/parseExpression/walkAST`. `resolveStateField` — в основном входе, не в `/runtime`.
  Свой адаптер (ADR-0007) для runtime НЕ нужен. Нужен тонкий хост-цикл (ниже), как `svelte-lang/src/lib/runtime.svelte.ts`.
- **Library без zod годится.** Runtime читает у Library только `root`, `toJSONSchema()`,
  `components[имя].props.shape[ключ]` (объект-маркер ради `markReactive`) и `functions[имя].fn`. `createLibrary` и zod
  не нужны; зависимость на zod для Core не требуется.
- **statementId:** у элемента верхнеуровневого statement — `statementId` и `componentId` (`"root"`, `"a"`). У
  inline-элемента `statementId` нет, есть `componentId = "<statement>.<n>"` (`root.0`). Для ключей сцены (SPEC §5.5)
  брать `componentId`.
- **Неразрешённые ссылки (R-6):** `ParseResult.meta.unresolved` — только имена. В дереве слот НЕ остаётся:
  ссылка в массиве выпадает (`[a, Text, b]` → 2 элемента), позиции нет. Позицию можно вывести самим публичными
  `split(tokenize(text))` + `parseExpression(stmt.tokens)`: ищем `{k:"Ref"}` с именем вне определённых; путь —
  statement + индексы `Comp.args`/`Arr.els` (в тесте: `root`, `[0, 2]`). Вариант (в) из R-6 без этого — один призрак
  на pending-statement. Решают люди.
- **Раннер interactions (R-12):** фактический headless-раннер — `packages/lang-core/src/runtime/renderer/__tests__/
  conformance.interactions.test.ts` + драйвер `headless.ts` там же. Копия для React —
  `packages/react-lang/src/__tests__/conformance.interactions.test.tsx`. L1: `packages/lang-core/src/__tests__/
  conformance.test.ts`. Все три — готовый образец для `tests/conformance`.
- **postinstall:** `node ./postinstall.cjs` отправляет установочный телеметрический пинг (id, версии Node/ОС,
  CI-признак; без PII), ошибки глотает. Отключается `OPENUI_TELEMETRY_DISABLED=1` или `DO_NOT_TRACK=1`.
  Runtime-телеметрия — только при `OPENUI_RUNTIME_TELEMETRY_ENABLED=1`.
- **Компоненты и library.json фикстур:** 12 (Stack root, Card, Text, Tag, Metric, Button, Form, Input, Select,
  SelectItem, Table, Col), функция `Upper`, действие `CopyToClipboard`.

## Формат library.json
`{ id, version, root, schema, components, functions, actions }`. `schema` = `LibraryJSONSchema`
(`{ properties, $defs, functions, actions }`): `$defs[Имя].properties` — props, порядок ключей = позиционный порядок
аргументов; `functions[N].params.properties` — аргументы. `components[Имя] = { signature, description }`.
Маркера reactive в JSON Schema нет: bindable-props берутся из `signature` регуляркой
`/(\w+)\??: \$binding</g` (`Input.value`). Тот же `schema` отдаётся парсеру как есть.

## Парсер
```ts
const p = createStreamingParser(schema, lib.root);        // schema = lib.schema
chunks.forEach((c, i) => p.push(c, i === chunks.length - 1)); // не бросает; root: ElementNode|null
p.getResult(true) // toEqual createParser(schema, lib.root).parse(chunks.join(''))
```
`ParseResult`: `root, meta{incomplete,unresolved,orphaned,statementCount,errors}, stateDeclarations,
queryStatements, mutationStatements`. `ElementNode`: `typeName, props, partial, hasDynamicProps, statementId?,
componentId?`. Тест: после каждого чанка результат валиден; конец стрима равен batch для всех кейсов `streaming/`.

## Runtime без фреймворка (минимальный адаптер)
```ts
const rt = createRendererRuntime({
  library,                               // Library-подобный объект, см. ниже; фиксирован на жизнь runtime
  toolProvider: () => ({ listTickets: async (args) => ({ rows: [] }) }), // map async-функций | MCP-клиент
  callbacks: () => ({ onAction: (e) => host(e) }),  // e: { type, params, humanFriendlyMessage, formState?, formName? }
  // initialState?: () => Record<string, unknown>
});
const stop = rt.subscribe(() => scheduleRedraw());  // store и query-результаты изменились
function draw(text: string, streaming: boolean) {
  rt.render(text, streaming);                  // memo; вычисляет tree
  mounted ? rt.commit() : (mounted = true, rt.mount());  // mount при первом, commit после каждого render
  return rt.render(text, streaming);           // { view, tree }, tree.root — ElementNode с вычисленными props
}
```
`tree = { root, isQueryLoading, queryErrors }`. `view` = `{ isStreaming, store, queryManager, evaluationContext,
triggerAction, getFieldValue, setFieldValue, applyDefault }`. Query/Mutation уходят в `toolProvider`; тест:
`Query("listTickets", {status: $status}, {rows: []})` — до ответа читаются defaults, после — данные, смена
`$status` вызывает повторно (`[{status:"open"},{status:"closed"}]`). Нужны макротики (`setTimeout 0`) и повторный
`draw`. `unmount()` в конце.

Действие: `await view.triggerAction(button.props.label, formName, button.props.action)`. `@Set` пишет в
`view.store` (`store.get("$sel")`), `@ToAssistant("m")` → `{type:"continue_conversation", humanFriendlyMessage:"m",
params:{}}`, `@OpenUrl(u)` → `{type:"open_url", params:{url}}`, кастомное `@CopyToClipboard("x")` →
`{type:"CopyToClipboard", params:{text:"x"}}`. Функции `@Upper($name)` считаются при `render` (нужен `fn`).

Ввод: `resolveStateField(name, props.value, view.store, view.evaluationContext, n => view.getFieldValue(form, n),
(n, v) => view.setFieldValue(form, "input", n, v))` → для `Input("search","", $query)` `isReactive: true`,
`setValue("x")` пишет в `$query`; иначе поле формы `{value, componentType}`. Новое дерево — после `subscribe`-вызова.

## Library-подобный объект (без zod)
```ts
const library = {
  root: lib.root, toJSONSchema: () => lib.schema,
  components: { Input: { props: { shape: { name: {}, value: markedByMarkReactive } } } }, // shape[ключ] — объект
  functions: { Upper: { fn: ({ text }) => String(text).toUpperCase() } },
};
```
Ключи `shape` — props компонента; `markReactive(obj)` на bindable. Тип приводится `as never` к `Library`.
Описания схем props runtime не читает.

## zod
В `package.json` zod нет; в тесте импортируется `zod/v4` (peer lang-core, установлен). `z.fromJSONSchema({...$defs.Input,
$defs})` работает, порядок `name, placeholder, value, rules` сохраняется, но для Core не нужен. Эталон conformance
использует `z.any()` + `markReactive`. Импортировать zod в `src/` без ADR нельзя.

## Открытое
- Позиции слотов — только самостоятельным переразбором (не API). Стабильность между версиями lang-core — `?`.
- Поведение `Form`/`formState` в `triggerAction` с формами проверено эталоном upstream, у нас не гоняли (`?`).

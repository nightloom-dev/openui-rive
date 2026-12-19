# Контракт внешнего API: `@openuidev/lang-core` 1.3 (проба AC-0.2)

Всё ниже проверено `tests/core/probe-lang-core.test.ts`. Эталон — клон thesysdev/openui, коммит в
`tests/conformance/fixtures/SOURCE.md`. Не проверено помечено «?».

## Ответы
- **Framework-free runtime есть.** `@openuidev/lang-core/runtime` экспортирует `createRendererRuntime`, `reactive`,
  `rendersSame`, `createFieldValidator`; остальное (парсер, store, evaluate, `resolveStateField`, `tokenize/split/
  parseExpression/walkAST`) — основной вход. Свой адаптер (ADR-0007) НЕ нужен, нужен тонкий хост-цикл (ниже), как
  `svelte-lang/src/lib/runtime.svelte.ts`.
- **Library без zod годится.** Runtime читает у Library только `root`, `toJSONSchema()`,
  `Object.keys(components)` (для подсказки unknown-component в `enrichErrors`; `components` — простой объект с ключом
  на каждый компонент), `components[имя].props.shape[ключ]` (объект-маркер ради `markReactive`) и `functions[имя].fn`.
  `createLibrary` и zod в нашем коде и в Library-объекте не нужны. Но сам lang-core импортирует `zod/v4` на верхнем
  уровне (`dist/index.mjs`, чанк `validation`, его же тянет `runtime.mjs`): zod — обязательный peer в рантайме, npm
  ставит его сам, он попадает в бандл.
- **statementId:** у элемента верхнеуровневого statement — `statementId` и `componentId` (`"root"`, `"a"`). У
  inline-элемента `statementId` нет, есть `componentId = "<statement>.<n>"` (`root.0`); n — сквозной счётчик
  в порядке обхода внутри statement, не индекс в массиве. При дописывании чанков уже выданные id не меняются (тест).
  Для ключей сцены (SPEC §5.5) брать `componentId`.
- **Неразрешённые ссылки (R-6):** `ParseResult.meta.unresolved` — только имена. В дереве слот НЕ остаётся:
  ссылка в массиве выпадает (`[a, Text, b]` → 2 элемента), позиции нет. Позицию можно вывести самим публичными
  `split(tokenize(text))` + `parseExpression(stmt.tokens)`: ищем `{k:"Ref"}` с именем вне определённых; путь —
  statement + индексы `Comp.args`/`Arr.els` (в тесте: `root`, `[0, 2]`). Вариант (в) из R-6 без этого — один призрак
  на pending-statement. Решают люди.
- **Раннер interactions (R-12):** фактический headless-раннер — `packages/lang-core/src/runtime/renderer/__tests__/
  conformance.interactions.test.ts` + драйвер `headless.ts` там же. Копия для React —
  `packages/react-lang/src/__tests__/conformance.interactions.test.tsx`. L1: `packages/lang-core/src/__tests__/
  conformance.test.ts`.
- **postinstall:** `node ./postinstall.cjs` (npm ci запускает его) шлёт в PostHog установочный пинг: `git -C
  <корень проекта> config --get remote.origin.url` (запуск git), солёный SHA-256 этого URL как `project_id`
  (иначе `REPOSITORY_URL` или путь), версии пакета и Node, платформа, релиз и архитектура ОС, менеджер пакетов и версия,
  CI-признак, признак Docker. Пишет `$XDG_CONFIG_HOME/openui/telemetry.json` (иначе `~/.config/openui/`), один раз
  печатает уведомление в stderr, ошибки глотает. Отключение: `OPENUI_TELEMETRY_DISABLED=1` или `DO_NOT_TRACK=1`;
  runtime-телеметрия — только при `OPENUI_RUNTIME_TELEMETRY_ENABLED=1`.
- **Компоненты и library.json фикстур:** 12 (Stack root, Card, Text, Tag, Metric, Button, Form, Input, Select,
  SelectItem, Table, Col), функция `Upper`, действие `CopyToClipboard`.

## Формат library.json
`{ id, version, root, schema, components, functions, actions }`. `schema` = `LibraryJSONSchema`
(`{ properties, $defs, functions, actions }`): `$defs[Имя].properties` — props, порядок ключей = позиционный порядок
аргументов; `functions[N].params.properties` — аргументы. `components[Имя] = { signature, description }`.
Маркера reactive в JSON Schema нет: bindable-props берутся из `signature` регуляркой
`/(\w+)\??: \$binding</g` (`Input.value`, `Select.value`).
Тип в контракте: `LibrarySpec { root, schema, components }` (`src/contracts`), `CoreOptions.library?: LibrarySpec`; кроме `root/schema/components` объявлены `id?`, `version?`, прочие поля в литерале не допускаются.

## Сигнатуры основного входа
- `createStore(): Store` (`get/set/subscribe/getSnapshot/initialize/dispose`)
- `evaluate(node: ASTNode, ctx: EvaluationContext, schemaCtx?): unknown`
- `evaluateRoot(result: Pick<ParseResult,"root"|"rootExpression">, evalCtx: EvalContext): ElementNode | null`
- `createQueryManager(toolProvider: ToolProvider | null): QueryManager`
- `mergeStatements(existing: string, patch: string, rootId?: string): string`
- `jsonToOpenUI(json: ElementNode, library: Library, options?): string`
- `resolveStateField<T>(name, bindingValue, store, evaluationContext, fieldGetter, fieldSetter): StateField<T>`
- `markReactive(schema: object): void`

## Парсер
```ts
const p = createStreamingParser(schema, lib.root);        // schema = lib.schema
chunks.forEach((c, i) => p.push(c, i === chunks.length - 1)); // не бросает; root: ElementNode|null
p.getResult(true) // toEqual createParser(schema, lib.root).parse(chunks.join(''))
```
`ParseResult`: `root, rootExpression?, meta{incomplete,unresolved,orphaned,statementCount,errors}, stateDeclarations,
queryStatements, mutationStatements`. `ElementNode`: `type:"element", typeName, props, partial, hasDynamicProps, statementId?,
componentId?`. Тест: после каждого чанка результат валиден, конец стрима равен batch (все `streaming/`).

## Runtime без фреймворка (минимальный адаптер)
```ts
const rt = createRendererRuntime({
  library,                               // Library-подобный объект, см. ниже; фиксирован на жизнь runtime
  toolProvider: () => ({ listTickets: async (args) => ({ rows: [] }) }), // map async-функций | MCP-клиент
  callbacks: () => ({ onAction: (e) => host(e) }),  // e: ActionEvent
});
const stop = rt.subscribe(() => scheduleRedraw());  // store и query-результаты изменились
function draw(text: string, streaming: boolean) {
  rt.render(text, streaming);                  // memo
  mounted ? rt.commit() : (mounted = true, rt.mount());  // mount при первом, commit после каждого render
  return rt.render(text, streaming);           // { view, tree }, tree.root — ElementNode с вычисленными props
}
```
`tree = { root, isQueryLoading, queryErrors }`. `view` = `{ isStreaming, store, queryManager, evaluationContext,
triggerAction, getFieldValue, setFieldValue, applyDefault }`. Query и `@Run(mutation)` уходят в `toolProvider` (оба проверены; Mutation — actions/007). Query:
`Query("listTickets", {status: $status}, {rows: []})` — до ответа читаются defaults, после — данные, смена
`$status` вызывает повторно (`[{status:"open"},{status:"closed"}]`). Достаточно дождаться промисов toolProvider
(микротаски, `await Promise.resolve()` в цикле) и перерисовать по `subscribe`; `setTimeout` не нужен (тест). `unmount()` в конце.

Действие: `await view.triggerAction(button.props.label, formName, button.props.action)`. `@Set` пишет в
`view.store` (`store.get("$sel")`), `@ToAssistant("m")` → `{type:"continue_conversation", humanFriendlyMessage:"m",
params:{}}`, `@OpenUrl(u)` → `{type:"open_url", params:{url}}`, кастомное `@CopyToClipboard("x")` →
`{type:"CopyToClipboard", params:{text:"x"}}`. Функции `@Upper($name)` считаются при `render` (нужен `fn`).

Ввод (state/002): `resolveStateField(name, props.value, view.store, view.evaluationContext, n => view.getFieldValue(form, n),
(n, v) => view.setFieldValue(form, "input", n, v))` → для `Input("search","", $query)` `isReactive: true`,
`setValue("x")` пишет в `$query`; иначе поле формы `{value, componentType}`.

## Library-подобный объект и zod
```ts
const library = { root: lib.root, toJSONSchema: () => lib.schema,
  components: { Input: { props: { shape: { name: {}, value: markedByMarkReactive } } } }, // shape[ключ] — объект
  functions: { Upper: { fn: ({ text }) => String(text).toUpperCase() } } };  // к Library: `as never`
```
Описания props runtime не читает. В `package.json`
zod нет; тест импортирует `zod/v4` (peer lang-core) только чтобы проверить `z.fromJSONSchema` на `$defs`: работает,
порядок ключей сохраняется; Core это не нужно. Импорт zod в `src/` — только через ADR.

## Открытое
- Позиции слотов — только своим переразбором (не API); стабильность между версиями lang-core — ?.
- `Form`/`formState` в `triggerAction`: проверено эталоном upstream, у нас не гоняли — ?.
- postinstall хранит в `telemetry.json` постоянный случайный id установки (UUID) и шлёт его как `distinctId`.
  В CI телеметрия отключена (`DO_NOT_TRACK=1` в workflow).

## Стандартная библиотека (`spec/openui-library.json`)
`openuiLibrary` из `@openuidev/react-ui` 0.20.6, root `Stack`, **82 компонента** (`npm run gen-spec`). Формат файла:
`{ root, components: {Имя: {signature, description}}, componentGroups, schema }`; `schema` — `LibraryJSONSchema`
(в `$defs` ещё `ActionExpression`). Группы: Layout — 10; Content — 11; Tables — 3; Charts (2D) — 6; Charts (1D) — 4; Charts (Scatter) — 3; Forms — 19; Buttons — 3; Data Display — 6; Cards — 17.

Card, CardHeader, TextContent, MarkDownRenderer, Callout, TextCallout, Image, ImageBlock, ImageGallery, CodeBlock, InlineHeader, Table, Col, EditableTable, BarChart, LineChart, AreaChart, RadarChart, HorizontalBarChart, Series, PieChart, RadialChart, SingleStackedBarChart, Slice, ScatterChart, ScatterSeries, Point, Form, FormControl, Label, Input, TextArea, Select, SelectItem, DatePicker, Slider, CheckBoxGroup, CheckBoxItem, RadioGroup, RadioItem, SwitchGroup, SwitchItem, ChipItem, Chips, OptionCard, OptionCards, Button, Buttons, IconButton, Stack, Tabs, TabItem, Accordion, AccordionItem, Steps, StepsItem, Carousel, Separator, TagBlock, Tag, Icon, EntityList, ListBlock, ListItem, Text, BoldText, IconText, ImageText, ImageTextLarge, MetricIndicatorInline, MetricIndicatorWithStrikethrough, SnippetCardItem, SnippetCardBlock, OverviewCardItem, OverviewCardBlock, ContextCardItem, ContextCardBlock, CompositeCardItem, CompositeCardBlock, VisualCardItem, VisualCardBlock, Modal.

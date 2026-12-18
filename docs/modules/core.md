# Модуль core

- Владелец: naezo (см. OWNERS)
- Пути: `src/modules/core/` `tests/core/` `spec/`
- Контракты: `src/contracts` (реализует `Core`), `docs/architecture/contracts/lang-core.md`, `kits/KIT.md` (props)
- Связанные ADR: ADR-0003, ADR-0005

## Назначение

Текст OpenUI Lang → плоская сцена. Без DOM. Парсер и рантайм — `@openuidev/lang-core`, свой код — слой
«элемент → примитивы → раскладка → сцена» (SPEC §5).

## Публичный API

`createCore(opts): Core` из `src/modules/core/index.ts`.

## Внутреннее устройство

```
текст → runtime/ (lang-core: парсер + renderer runtime) → дерево элементов с вычисленными props
      → components/ (элемент → VNode из примитивов) → layout/ (VNode → Yoga → Scene + обработчики по ключу)
      → scene/ (createCore: склейка, dispatch, фокус, ошибки после end)
```

- Ещё не в `main` (M0): призраки — `CoreOptions.ghosts` принимается, но игнорируется, сцена всегда strict, а
  `Ctx.children` `Ghost` не даёт (l9z.14, A-8).
- `applyPatch` (SPEC §5.6): на чанк — `mergeStatements(base, завершённая часть патча)`, где `base` — текст на начало
  патча. Границы statements даёт язык: `mergeStatements('', патч)` снимает ограду (§1.2), `split(tokenize())` режет
  (скобки, строки, многострочный тернарный оператор). Сливаются все statements, кроме последнего: его граница
  предварительная, пока не пришёл первый символ тела следующего (или `done`), поэтому слияние отстаёт на один statement.
  Считается от `base`, а не поверх слитого: сборка мусора посреди патча не ломает итог, итог не зависит от
  разбиения. Push посреди патча дописывается в `base`. Ключи узлов, `ctx.local`, `$state` и фокус неизменённых
  частей сохраняются. `$x = null` не удаляет ключ из store `state()` (language.md §7), как и до патча.
- `layout/kit-stub.ts` — заглушка кита: токены по умолчанию и оценка текста по длине строки в любой среде, без
  `canvas.measureText` (SPEC §5.4 разрешает её только в браузере, а Core без DOM). `layout/probe.ts` — проба Y1
  (AC-0.3), живёт ради `tests/core/yoga.bench.test.ts`, из `index.ts` не экспортируется.
- Узел с primitive `Number` меряется стилем `Number` кита (`text.style = 'Number'`, строка = нарисованный текст) и не переносится (layout меряет без предела ширины; в узком родителе rect обрезается по доступной ширине при любом выравнивании, рисует с обрезкой кит).
- Доступная ширина перед `Kit.measure` берётся с допуском `MEASURE_EPS` (0.01 px) и округляется до сотых: Yoga отдаёт ширину, округлённую до float32 (61.599998 вместо 61.6), и без допуска текст, в точности вошедший в ряд, переносился бы на вторую строку; только при w > 0, нулевая ширина передаётся как есть.
- Помощники компонентов (`str`, `look`, `textLeaf`, `column`, `row`, `asArray`, `elsOf`, `cell`, `divider`) — в
  `components/render.ts`; копии в `data.ts` убирает egl.10.

- Узкая ширина (0et.19): ярлыки `Tabs` и ряд `Buttons` переносятся (`wrap`, `align: start` — обход 0et.23: при `stretch` Yoga перемеряет текст на float32-ширине и удваивает высоту); `Image` в ряду сжимается (`shrink: 1`). Ряд `Stack` без `wrap` на узкой ширине переполняется — сжатие ниже min-content в Yoga рвёт слова, модель должна ставить `wrap`.
- Внутренний контракт — `src/modules/core/types.ts`: `VNode`, `VStyle`, `Len`, `Handlers`, `El`, `Ctx`,
  `ComponentFn`. Меняет его только лид.
- `runtime/` — `createRendererRuntime` из `@openuidev/lang-core/runtime` с Library-подобным объектом, собранным из
  JSON-спеки без zod и React (`docs/architecture/contracts/lang-core.md`).
- Компонент — чистая функция `(el, ctx) => VNode`: без раскладки в пикселях, без своего состояния. Размеры — в
  единицах `KitTokens.space` (`Len`), текст — лист с `text: {style, text}`, размер текста даёт `Kit.measure`,
  отступы — компонент (A-7). Вложенные элементы — `ctx.children`, действия — `ctx.action`, ввод — `ctx.field`,
  UI-состояние (вкладка, каретка) — `ctx.local`.
- Узел с `primitive` попадает в сцену со своим rect; его `children` рисуются поверх (z = глубина).
- Графики и модалки: `VNode.line` (Segment между точками), `VNode.at` (Dot в точке), `VNode.overlay` (поверх сцены).
- Ключ узла сцены = `owner` (componentId элемента: имя statement, у inline-вызова — `имя.n`; без него —
  statementId) + путь из `VNode.id`; повтор ключа в сцене — суффикс `#n`. Префикс — всегда имя statement, как
  требует контракт (`statementId/путь`).
- События: `VNode.on` → раскладка собирает `Map<key, Handlers>` → `Core.dispatch` вызывает обработчик по ключу.
- `submit` (ADR-0007): `Form` кладёт в `ctx.submit` (через `within`) клик первой кнопки с действием (`firstClick` в render.ts); однострочный `Input` ставит его в `on.submit`, TextArea — нет. Нет обработчика — событие игнорируется.
- Один `dispatch` — одно `onChange` в конце. `focus` запоминает только ключ из текущей сцены; `layout` сбрасывает `focusedKey()`, если узла в сцене больше нет.
- `onHostAction` отдаёт `{action, args, event}`: `event` — событие рантайма как есть (ADR-0007); объект рантайма только для чтения (`formState` — живые данные стора, подписчик его не меняет). Поле формы пишется как
  `{value, componentType}`, `componentType` — `typeName` в нижнем регистре (`Input` → `input`; для остальных видов эталона нет).

## Зависит от

`src/contracts`; `@openuidev/lang-core`, `yoga-layout`, `marked`; `spec/openui-library.json`.

## Заметки для воркера

- Не импортируй DOM, `node:`, `zod` (ADR-0005, `contracts/lang-core.md`), Rive (ADR-0004) и другие модули. Машина
  ловит только импорт других модулей (INV-6), остальное — ревью. Кит приходит через `Core.setKit`, до него —
  заглушка токенов и `measure`.
- `spec/openui-library.json` меняется только через `npm run gen-spec` (`spec/gen-spec.sh`).
- Ключ узла — `statementId/путь внутри компонента`, стабилен между чанками (SPEC §5.5).
- Реестр компонентов сборный: задача по группе компонентов правит только свой файл (`components/{forms2,charts,content,
  layout3,cards}.ts`), `components/index.ts` не трогает.
- Стрим: `lang-core` отдаёт недописанные значения (строки enum, числа, массивы). Enum — через белый список (`look`),
  путь узла с primitive не исчезает и не меняет primitive при дописывании (AC-4) — проверяй посимвольным стримом через
  `createRuntime().draw(prefix, true)` (образец `tests/core/components-stream.test.ts`).
- Оборванную escape-последовательность в конце текста стрима срезает `runtime.draw` (A-13) — в компонентах это не нужно.
- Пока идёт стрим, `runtime.draw` срезает ещё и оборванный бинарный оператор после операнда (`Stack([t]) /`, `5 ==`; одиночный `/` —
  начало `//`; вне строки) и держит прежнее определение имени, пока его переопределение (последняя строка без перевода строки) не
  завершено; после `end()` не срезается и не держится ничего. Другой компонент в переопределении — законная смена примитива.
- Призраки рисует `Ctx.children` (`scene/ghosts.ts`) только в рисуемых слотах: ссылка внутри неактивной вкладки, закрытой модалки,
  свёрнутого Accordion, неактивного слайда Carousel или ложной ветки тернарника призрака не получает (0et.12).

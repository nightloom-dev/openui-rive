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

- Подробности поведения (`applyPatch`, заглушка кита, `Number`, допуск измерения, `dispatch`, `onHostAction`) — `docs/modules/core-details.md`.
- Помощники компонентов (`str`, `look`, `textLeaf`, `column`, `row`, `asArray`, `elsOf`, `cell`, `divider`) — в
  `components/render.ts`; копии в `data.ts` убирает egl.10.

- Узкая ширина (0et.19): ярлыки `Tabs` и ряд `Buttons` переносятся (`wrap`, `align: start` — обход 0et.23: при `stretch` Yoga перемеряет текст на float32-ширине и удваивает высоту); `Image` в ряду сжимается (`shrink: 1`). Ряд `Stack` без `wrap` на узкой ширине переполняется — сжатие ниже min-content в Yoga рвёт слова, модель должна ставить `wrap`.
- Tabs в стриме (egl.33): пока нет клика, активна первая показанная (`first` в `ctx.local`; lang-core выбрасывает вкладку с неразрешённым содержимым), после end() — первая, как в batch.
- Поля в ряду (0et.34): `fieldBox` в `forms.ts`, `minW: 8`; в колонке = stretch.
- Ряд с `wrap` (0et.52, 0et.67): дети делят ряд (`w: 24`, `grow: 1`, `maxW: 100%`), кроме короткого списка `NATURAL` в `components/layout.ts` (текст, Tag, Button(s), TagBlock, Select, Image, Callout, CodeBlock, Stack-ряд без wrap) и узлов со своей `w`; новый компонент по умолчанию растёт.
- Текст и Image в ряду без wrap (0et.64): `layout.ts` — min-content из `Kit.measure` самого длинного слова, не шире ряда; Image не уже 4 единиц и уступает первым — shrink 1 у текста, только если ряд переполнен и после этого; ряд с полем не трогается.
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
  Размер `at` с `text`: `Kit.measure` через общий кеш вызова `layoutScene`, maxWidth = `style.w`, если задан; при заданных `w` и `h`, у `line` и у узла с детьми в потоке measure не зовётся. Content-box родителя считается один раз на всех его `line`/`at`-детей.
- Ключ узла сцены = `owner` (componentId элемента: имя statement, у inline-вызова — `имя.n`; без него —
  statementId) + путь из `VNode.id`; повтор ключа в сцене — суффикс `#n`. Префикс — всегда имя statement, как
  требует контракт (`statementId/путь`).
- Предел глубины (AC-6): Yoga wasm падает на ~410 уровнях узлов и после этого мёртв до перезапуска, поэтому `layoutScene` строит не больше 200 уровней
  (глубже — один `Fallback` с тем же `id`/`owner`, ключ не меняется), а `renderElement` не рекурсирует глубже 200 элементов.
- У padded-узла `minWidth = 2·pad.h + 1` (content-box ≥ 1 px; при 0 Yoga в shrink-to-fit давал высоты до 1e38 и NaN, 0et.73).
- AC-6: Yoga экспоненциален по высоте под shrink-to-fit контейнером (ребёнок ряда; ребёнок колонки с `align`/`self` не stretch). Контейнер без своей `w` при высоте > 12 (`MAX_H`; на пути длиннее 40 уровней — > 3) получает `w: 0` + `grow` в ряду или `w: 100%` в колонке: меняется только rect; контейнер, у которого все дети вне потока (overlay Modal, absolute), не растягивается. Остаток — полином (хребет колонок × поддеревья: узлы × глубина, ~2 с на 6000 узлов глубины 185). `errors()`: `max-depth` (message про растяжку, глубже 200 — про Fallback).
- Ошибки рендера кадра (`Ctx.report`, собираются заново на каждой перерисовке, видны в `errors()` только после end()): `render-error`
  (`statementId` элемента, message исключения) и `max-depth` (одна запись на видимое дерево кадра: на вкладке без глубокого поддерева записи нет, при возврате она снова есть; так же ведёт себя `render-error` в неактивной вкладке).
- События: `VNode.on` → раскладка собирает `Map<key, Handlers>` → `Core.dispatch` вызывает обработчик по ключу.
- `submit` (ADR-0007): `Form` кладёт в `ctx.submit` (через `within`) клик первой кнопки с действием (`firstClick` в render.ts); однострочный `Input` ставит его в `on.submit`, TextArea — нет. Нет обработчика — событие игнорируется.
- Ввод посреди стрима (`makeCtx.field`, перенос записанного по `componentId`) — `docs/modules/core-details.md`.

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
- `@Each(…, Tag())` в `Col.data` — компоненты; `height` графика — px (80…800).
- Оборванную escape-последовательность в конце текста стрима срезает `runtime.draw` (A-13) — в компонентах это не нужно.
- Пока идёт стрим, `runtime.draw` срезает ещё и оборванный бинарный оператор после операнда (`Stack([t]) /`, `5 ==`; одиночный `/` —
  начало `//`; вне строки) и держит прежнее определение имени, пока его переопределение не завершено (граница — как в `split` lang-core: перевод строки вне скобок и `?`, дальше не `?`; на `)`/`]`/`}`/`"` без `?` — сразу); после `end()` не срезается и не держится ничего. Другой компонент в переопределении — законная смена примитива.
- Призраки рисует `Ctx.children` (`scene/ghosts.ts`) только в рисуемых слотах: ссылка внутри неактивной вкладки, закрытой модалки,
  свёрнутого Accordion, неактивного слайда Carousel или ложной ветки тернарника призрака не получает прямая ссылка (ссылка внутри компонента ложной ветки — `a/~ghost` в конце root) (0et.12). Недописанный или выброшенный lang-core родитель-ссылка в слоте Modal держит свой призрак на месте, пока не появится в дереве (egl.32). Слайды Carousel — вложенные массивы: слот и хозяин — `car:slide<N>` (N — видимый слайд); в варианте «в» только слайд 0.

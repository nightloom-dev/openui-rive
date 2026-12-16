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
      → scene/ (createCore: склейка, dispatch, фокус, призраки, ошибки после end)
```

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
- Ключ узла сцены = `owner` (componentId элемента) + путь из `VNode.id`; повтор ключа в сцене — суффикс `#n`.
- События: `VNode.on` → раскладка собирает `Map<key, Handlers>` → `Core.dispatch` вызывает обработчик по ключу.

## Зависит от

`src/contracts`; `@openuidev/lang-core`, `yoga-layout`, `marked`; `spec/openui-library.json`.

## Заметки для воркера

- Не импортируй DOM и другие модули. Кит приходит через `Core.setKit`, до него — заглушка токенов и `measure`.
- `spec/openui-library.json` меняется только через `npm run gen-spec` (`spec/gen-spec.sh`).
- Ключ узла — `statementId/путь внутри компонента`, стабилен между чанками (SPEC §5.5).
- Реестр компонентов сборный: задача по группе компонентов правит только свой файл (`components/{forms2,charts,content,
  layout3,cards}.ts`), `components/index.ts` не трогает.
- Стрим: `lang-core` отдаёт недописанные значения (строки enum, числа, массивы). Enum — через белый список (`look`),
  путь узла с primitive не исчезает и не меняет primitive при дописывании (AC-4) — проверяй посимвольным стримом через
  `createRuntime().draw(prefix, true)` (образец `tests/core/components-stream.test.ts`).
- Оборванную escape-последовательность в конце текста стрима срезает `runtime.draw` (A-13) — в компонентах это не нужно.

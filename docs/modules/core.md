# Модуль core

- Владелец: naezo (см. OWNERS)
- Пути: `src/modules/core/` `tests/core/` `spec/` `scripts/gen-spec.sh`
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

- Внутренний контракт — `src/modules/core/types.ts`: `VNode`, `VStyle`, `Len`, `Handlers`. Меняет его только лид.
- Компонент — чистая функция «элемент → VNode»: без раскладки в пикселях, без состояния. Размеры — в единицах
  `KitTokens.space` (`Len`), текст — лист с `text: {style, text}`, размер даёт `Kit.measure`.
- Узел с `primitive` попадает в сцену со своим rect; его `children` рисуются поверх (z = глубина).
- Ключ узла сцены = `owner` (componentId элемента) + путь из `VNode.id`; повтор ключа в сцене — суффикс `#n`.
- События: `VNode.on` → раскладка собирает `Map<key, Handlers>` → `Core.dispatch` вызывает обработчик по ключу.

## Зависит от

`src/contracts`; `@openuidev/lang-core`, `yoga-layout`, `marked`; `spec/openui-library.json`.

## Заметки для воркера

- Не импортируй DOM и другие модули. Кит приходит через `Core.setKit`, до него — заглушка токенов и `measure`.
- `spec/openui-library.json` меняется только через `scripts/gen-spec.sh`.
- Ключ узла — `statementId/путь внутри компонента`, стабилен между чанками (SPEC §5.5).

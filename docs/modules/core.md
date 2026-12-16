# Модуль core

- Владелец: naezo (см. OWNERS)
- Пути: `src/modules/core/` `tests/core/` `spec/` `scripts/gen-spec.sh`
- Контракты: `src/contracts` (реализует `Core`), `docs/architecture/contracts/lang-core.md`, `kits/KIT.md` (props)
- Связанные ADR: ADR-0003, ADR-0005

## Назначение

Текст OpenUI Lang → плоская сцена. Без DOM. Парсер и рантайм — `@openuidev/lang-core`, свой код — слой
«элемент → примитивы → раскладка → сцена» (SPEC §5).

## Публичный API

`createCore(opts): Core` из `src/modules/core/index.ts`. Внутри: `runtime/` (парсер, store, действия),
`components/` (компонент → VNode из примитивов), `layout/` (Yoga), `scene/` (ключи, призраки, enter/exit).

## Зависит от

`src/contracts`; `@openuidev/lang-core`, `yoga-layout`, `marked`; `spec/openui-library.json`.

## Заметки для воркера

- Не импортируй DOM и другие модули. Кит приходит через `Core.setKit`, до него — заглушка токенов и `measure`.
- `spec/openui-library.json` меняется только через `scripts/gen-spec.sh`.
- Ключ узла — `statementId/путь внутри компонента`, стабилен между чанками (SPEC §5.5).

# Модуль contract

- Владелец: naezo (см. OWNERS)
- Пути: `src/contracts/`
- Контракты: сам и есть контракт Core ↔ Host
- Связанные ADR: ADR-0003, ADR-0005, ADR-0007, ADR-0013

## Назначение

Типы на стыке «текст → сцена» (Core) и «сцена → пиксели» (хост), плюс JSON-сцены для работы хоста и
песочницы без Core. Источник — SPEC §4.1, §4.3.

## Публичный API

`src/contracts/index.ts`: `Primitive`, `PRIMITIVES`, `KIT_PRIMITIVES`, `HOST_PRIMITIVES`, `Role` и `ROLES`, `Rect`,
`SceneNode`, `Scene`, `StreamTelemetry`, `ChartPayload`, `ChartSeries`, `HostEvent`, `ActionEvent`, `KitTokens`, `Kit`, `Core`,
`CoreError`, `CoreOptions`, `CustomComponentSpec`, `CustomComponentProp`, `LibrarySpec`, `CreateCore`, `sceneProblems`.
`src/contracts/fixtures/index.ts`: `scenes.{form,chart,nodes300}`, `streamFrames` — JSON-сцены из
`fixtures/scenes/*.json`.

Сверх SPEC §4.1 — только дополнения ADR-0005 и ADR-0007 (в коде помечены «v0+»): `HostEvent` `submit` (Enter в поле
формы), `HostEvent` `dismiss` без ключа (egl.40: клик мимо узлов и Escape закрывают открытое меню Select) и поле `event` в `onHostAction` (исходное событие действия для conformance L2).

v1 (ADR-0013, в коде помечено «v1», только добавления): примитивы хоста `Chart`, `Custom`, `Icon` (артборда в ките
нет; kit-lint сверяется с `KIT_PRIMITIVES`); `SceneNode.justPatched`, `chart`, `custom`; `Scene.stream` (фазу
`stalled` ставит хост); `HostEvent` `input.selectionEnd`, `vmChange`, `vmEvent`; описание компонента из .riv
`CustomComponentSpec` — чистый JSON, Rive в Core не попадает; `CoreOptions.customComponents` и
`Core.registerCustomComponents`; `KitTokens.bg`; `ghosts` по умолчанию `false`.

Семантика сцены: ключ уникален, один ключ — один примитив на весь стрим; призрак ссылки `x` — `x/~ghost`;
`rotate` — по часовой вокруг центра rect; `nodes` — в порядке обхода дерева (ADR-0005).

## Зависит от

Ничего (INV-7).

## Заметки для воркера

Путь закрыт воркерам. Нужна правка — задача `decision` на naezo; изменение экспортов — ADR и лид-ветка.

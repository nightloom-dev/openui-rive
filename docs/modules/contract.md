# Модуль contract

- Владелец: naezo (см. OWNERS)
- Пути: `src/contracts/`
- Контракты: сам и есть контракт Core ↔ Host
- Связанные ADR: ADR-0003, ADR-0005

## Назначение

Типы на стыке «текст → сцена» (naezo) и «сцена → пиксели» (unwinned), плюс JSON-сцены для работы хоста и
песочницы без Core. Источник — SPEC §4.1, §4.3.

## Публичный API

`src/contracts/index.ts`: `Primitive` и `PRIMITIVES`, `Role` и `ROLES`, `Rect`, `SceneNode`, `Scene`, `HostEvent`, `ActionEvent`,
`KitTokens`, `Kit`, `Core`, `CoreError`, `CoreOptions`, `CreateCore`, `sceneProblems`.
`src/contracts/fixtures/index.ts`: `scenes.{form,chart,nodes300}`, `streamFrames` — JSON-сцены из
`fixtures/scenes/*.json`.

Сверх SPEC §4.1 — только дополнения ADR-0005 и ADR-0007 (в коде помечены «v0+»): `HostEvent` `submit` (Enter в поле
формы), `HostEvent` `dismiss` без ключа (egl.40: клик мимо узлов и Escape закрывают открытое меню Select) и поле `event` в `onHostAction` (исходное событие действия для conformance L2). Долг: `CoreOptions.library` —
`unknown`, хотя проба AC-0.2 закрыта; реальный тип `LibrarySpec` пока во внутренностях core (openui_rive-vio).

Семантика сцены: ключ уникален, один ключ — один примитив на весь стрим; призрак ссылки `x` — `x/~ghost`;
`rotate` — по часовой вокруг центра rect; `nodes` — в порядке обхода дерева (ADR-0005).

## Зависит от

Ничего (INV-7).

## Заметки для воркера

Путь закрыт воркерам. Нужна правка — задача `decision` на naezo; изменение экспортов — ADR и approve лида
unwinned (PHASE0 §3).

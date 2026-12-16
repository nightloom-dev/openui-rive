# Модуль contract

- Владелец: naezo (см. OWNERS)
- Пути: `src/contracts/`
- Контракты: сам и есть контракт Core ↔ Host
- Связанные ADR: ADR-0003, ADR-0005

## Назначение

Типы на стыке «текст → сцена» (naezo) и «сцена → пиксели» (unwinned), плюс JSON-сцены для работы хоста и
песочницы без Core. Источник — SPEC §4.1, §4.3.

## Публичный API

`src/contracts/index.ts`: `Primitive`, `Rect`, `SceneNode`, `Scene`, `HostEvent`, `KitTokens`, `Kit`, `Core`.
`src/contracts/fixtures/` — JSON-сцены.

## Зависит от

Ничего (INV-7).

## Заметки для воркера

Путь закрыт воркерам. Нужна правка — задача `decision` на naezo; изменение экспортов — ADR и approve лида
unwinned (PHASE0 §3).

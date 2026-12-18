# Модуль debug

- Владелец: naezo (см. OWNERS)
- Пути: `src/modules/debug/`
- Контракты: `src/contracts` (`Scene`)
- Связанные ADR: ADR-0003

## Назначение

Отладочный рендерер сцены на Canvas2D: прямоугольники с подписями, без Rive и без кита (PHASE0 §4). Им
проверяется Core до готовности хоста.

## Публичный API

`drawScene(ctx, scene)` из `src/modules/debug/index.ts`. В `src/index.ts` (пакет) не входит.

Потребителей в коде пока нет: песочница рисует своим `playground/render2d.ts` (с hit-test и темами). Замена его
на `drawScene` — l9z.16 (unwinned); `playground/` — склейка и может импортировать `src/modules/debug` напрямую.

## Зависит от

`src/contracts`.

## Заметки для воркера

Никакой логики раскладки: рисуется ровно то, что в `Scene`.

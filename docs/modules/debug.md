# Модуль debug

- Владелец: naezo (см. OWNERS)
- Пути: `src/modules/debug/`
- Контракты: `src/contracts` (`Scene`)
- Связанные ADR: ADR-0003

## Назначение

Отладочный рендерер сцены на Canvas2D: прямоугольники с подписями, без Rive и без кита (PHASE0 §4). Им
проверяется Core до готовности хоста.

## Публичный API

`drawScene(ctx, scene, chart?)` (`chart` — `drawChart` из `src/modules/web`: модули не импортируют друг друга, его передаёт вызывающий) из `src/modules/debug/index.ts`. В `src/index.ts` (пакет) не входит.

Потребитель: песочница (`playground/main.ts`, переключатель `2d`); `playground/` — склейка и импортирует
`src/modules/debug` напрямую.

## Зависит от

`src/contracts`.

## Заметки для воркера

Никакой логики раскладки: рисуется ровно то, что в `Scene`.

# ADR-0005: Зависимости Core и дополнения контракта v0

- Статус: accepted (approve лида unwinned на 6ac173d, тред openui_rive-wisp-dj0, 2026-12-16)
- Дата: 2026-12-16
- Машина/автор: naezo
- Задача: openui_rive-ejy.2 (N2a)

## Контекст

SPEC §4.1 задаёт типы контракта, но в нём нет способа создать `Core`, показать ошибки в панели песочницы
(SPEC §5.1 п.4), прочитать `$state` (L2, проверка hot-swap AC-13) и проверить JSON-сцену: TS выводит из JSON
`primitive: string`, `satisfies Scene` на импорте не работает. Core нужны парсер и рантайм языка, раскладка,
разбор Markdown (SPEC §3.3). В режиме хакатона реализация начинается против черновика, не дожидаясь approve.

## Варианты

1. Только SPEC §4.1; ошибки, `$state` и фабрику каждый модуль берёт из внутренностей Core — нарушает INV-6.
2. SPEC §4.1 дословно + минимальные дополнения, все аддитивные.

## Решение

Вариант 2. `src/contracts/index.ts` = SPEC §4.1 без изменений и дополнения «v0+»:

- `PRIMITIVES`, `ROLES` — рантайм-списки; `Primitive` и `Role` выводятся из них (для `kit-lint`, debug, проверок).
- `Core.errors(): CoreError[]` (`{code, statementId?, message}`), до `end()` — пусто. `Core.state()` — снимок
  `$state`.
- `CoreOptions { library?, ghosts?, tools?, functions? }` и `CreateCore`; сама `createCore` — в модуле core,
  наружу через `src/index.ts`. Тип `library` уточняется после пробы AC-0.2 — уточнён: `LibrarySpec` в src/contracts (openui_rive-vio).
- `sceneProblems(scene): string[]` — рантайм-проверка сцены; пустой список = годна.
- JSON-сцены `src/contracts/fixtures/scenes/*.json` и `fixtures/index.ts`: `scenes.{form,chart,nodes300}`,
  `streamFrames` (4 кадра одного стрима с призраками).

Уточнения семантики (в SPEC их нет, допущения A-2…A-5):

- Ключ уникален в сцене, один ключ — один примитив на весь стрим. Призрак ссылки `x` — ключ `x/~ghost`; когда
  ссылка разрешилась, он пропадает и появляются `x`, `x/…`. Хосту хватает diff по ключам.
- `rotate` — радианы по часовой, вокруг центра `rect`. `z` — порядок отрисовки, при равенстве — порядок в `nodes`.
- `nodes` идут в порядке обхода дерева — по нему хост считает `enterStagger`.
- `Kit.measure(style, …)`: `style` — значение `Text.style` или имя примитива с текстом.

Зависимости Core: `@openuidev/lang-core` ^1.3 (парсер, `./runtime` — renderer runtime без фреймворка; peer `zod`
ставится npm сам), `yoga-layout` ^3, `marked` ^18 (только lexer).

Контракт v0 заморожен 2026-12-16 на коммите 6ac173d. Значения `tone` — из `kits/KIT.md`: `neutral`, `accent`,
`positive`, `negative`, `warning`.

## Последствия

- Инварианты: новых нет.
- Зависимости: `@openuidev/lang-core`, `yoga-layout`, `marked` → ADR-0005.
- Затронутые модули: core реализует `Core`/`CreateCore`; web и playground читают сцену, шлют `HostEvent`,
  показывают `errors()`; debug рисует сцены; kits сверяет артборды с `PRIMITIVES`.
- `@openuidev/lang-core` при установке запускает свой `postinstall` (телеметрия пакета) — отметить в README.

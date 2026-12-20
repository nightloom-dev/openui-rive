# Архитектура openui_rive

> Фиксируется в M0. Расхождение с кодом разбирает `arch-auditor`. Подробности — SPEC §3–§6, решения — `adr/`.

## Стек

TypeScript, Vite, npm, Node 24. Парсер и рантайм языка — `@openuidev/lang-core` 1.3; раскладка — `yoga-layout`;
рендер — `@rive-app/webgl2-advanced` (один WebGL2-canvas); тесты — vitest и Playwright. React нет нигде.

## Модули

| Модуль | Назначение | Владелец | Док |
| --- | --- | --- | --- |
| root | сборка, скрипты, CI, деплой, `src/index.ts`, README, npm-пакет | naezo | `docs/modules/root.md` |
| contract | типы на стыке Core ↔ Host: `Scene`, `HostEvent`, `Kit`, `Core`; JSON-сцены | naezo | `docs/modules/contract.md` |
| core | текст OpenUI Lang → сцена: runtime, компоненты, раскладка, сцена, патчи | naezo | `docs/modules/core.md` |
| debug | отладочный canvas2d-рендерер сцены без Rive | naezo | `docs/modules/debug.md` |
| conformance | L1, L2, тест фокуса, отчёт | naezo | `docs/modules/conformance.md` |
| web | host Rive: canvas, пул артбордов, ввод, кит-лоадер, hot-swap, DOM-зеркало | unwinned | `docs/modules/web.md` |
| kits | `KIT.md`, `kit-lint`, `kitgen` (`.riv` генерируются кодом, ADR-0012) | unwinned | `docs/modules/kits.md` |
| playground | песочница, пробы, галерея, отчёт, бенчи | unwinned | `docs/modules/playground.md` |
| llm | промпт, BYOK, запись реплеев | unwinned | `docs/modules/llm.md` |
| native | нативное окно C++ (P2), вне `verify` | unwinned | `docs/modules/native.md` |

## Границы и контракты

- Код: модуль импортирует другой только через `src/contracts` (INV-6, INV-7). `src/index.ts`, `playground/`,
  `native/` и тесты склеивают модули.
- Машиной проверено (`npm run arch` = `depcruise src`): `src/modules/*` ↔ `src/modules/*`, контракты → модули,
  циклы и тесты в `src/`. Не проверено: `playground/`, `kits/`, `tests/` (не обходятся), импорт из `src/modules/*`
  в `playground/`/`kits/`/`native/`, DOM, `node:` и `zod` в Core — держится на ревью.
- Сейчас (M0): `playground/` берёт Core только из `src/index.ts` (`createCore`) и типы из `src/contracts`; хоста
  `src/modules/web/` в `main` ещё нет. Тесты core/conformance ходят во внутренности core (`runtime/`, `layout/`,
  `components/`, `types.ts`).
- `src/contracts` (владелец naezo) — плоская сцена и события; `kits/KIT.md` (владелец unwinned) — контракт
  `.riv`-кита. Правка любого — ADR и approve второго лида (PHASE0 §3).
- Заметки по внешним API — `docs/architecture/contracts/`: есть `lang-core.md`, `llm.md` и `rive.md` (вызовы
  рантайма Rive, ограничения, числа проб; ADR-0004 accepted).

## Потоки данных

```
текст (LLM / реплей) → core: lang-core (parser + runtime) → дерево элементов
  → компоненты → примитивы (VNode) → Yoga (+ Kit.tokens, Kit.measure) → Scene {key, primitive, rect, props}
  → web: пул артбордов Rive по ключу, пружина rect → пиксели
HostEvent {click | input | change | focus | blur | submit} ← web (hit-test, скрытый <input>) → core.dispatch
```

Внутри core: `runtime/` → `components/` (сборный реестр: T1 + файлы групп `forms2`, `charts`, `content`,
`layout3`, `cards`; неизвестное → `Fallback`) → `layout/` (Yoga, сцена и `Map<key, Handlers>`) → `scene/core.ts`
(`createCore`: склейка, dispatch, фокус, ошибки после `end()`). Ключ = `componentId` элемента + путь VNode.

Состояние живёт только в Core; hot-swap = новый `.riv`, те же ключи и props. Призраки — визуальный слой сцены,
дерево разбора и conformance их не видят (R-6). Ещё не в `main` (M0): призраки (`CoreOptions.ghosts` пока
игнорируется, сцена всегда strict — l9z.14), построчный `applyPatch` (сейчас merge целиком на `done` — 0et.5),
L2 и тест фокуса (0et.4).

## Решения

- ADR-0001 — решения фиксируем в ADR. ADR-0002 — тулчейн профиля ts.
- ADR-0003 — раскладка репо по профилю ts с модулями ТЗ; Vite с корнем в корне репо.
- ADR-0004 — `@rive-app/webgl2-advanced` для хоста (accepted 2026-12-17, см. `contracts/rive.md`); Core Rive не импортирует.
- ADR-0005 — зависимости Core (`lang-core`, `yoga-layout`, `marked`) и дополнения контракта v0: `PRIMITIVES`,
  `errors()`, `state()`, `CoreOptions`, `sceneProblems`, JSON-сцены; ключ призрака `x/~ghost`.
- ADR-0010 — `@anthropic-ai/sdk` за интерфейсом провайдера в `src/modules/llm/`.
- ADR-0012 — киты генерирует `kits/kitgen/` (`.riv`, manifest, metrics), редактор Rive не нужен.
- ADR-0014 — kitgen даёт 21 базовый примитив и демо-компоненты; из Rive Editor (человек) — override-киты и кастомные
  `.riv` в `kits/sources/` с исходниками `.rev`.
- ADR-0016 — шрифты китов (OFL) и шрифт иконок Lucide (ISC) в `kits/kitgen/fonts/`; иконка — артборд `Icon` кита.
- ADR-0017 — `Core.restoreState(values)`: вернуть `$state` (из `state()` или `openui:context`) в любой момент.
- ADR-0018 — продолжения переноса inline-текста (`<отрезок>.<n>`) — раскладка: могут исчезать при перераскладке, AC-4 их не держит.
- ADR-0019 — `Chart` рисует хост на слое Canvas 2D поверх холста Rive (`chartLayer`), цвета серий — `KitTokens.chart`.
- ADR-0020 — база и кит по умолчанию — Blueprint (решение человека); Editorial удаляется следующей задачей.

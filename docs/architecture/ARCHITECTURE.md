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
| kits | `KIT.md`, `kit-lint`, файлы `.riv` | unwinned | `docs/modules/kits.md` |
| playground | песочница, пробы, галерея, отчёт, бенчи | unwinned | `docs/modules/playground.md` |
| llm | промпт, BYOK, запись реплеев | unwinned | `docs/modules/llm.md` |
| native | нативное окно C++ (P2), вне `verify` | unwinned | `docs/modules/native.md` |

## Границы и контракты

- Код: модуль импортирует другой только через `src/contracts` (INV-6, INV-7). `src/index.ts`, `playground/`,
  `native/` и тесты склеивают модули.
- `src/contracts` (владелец naezo) — плоская сцена и события; `kits/KIT.md` (владелец unwinned) — контракт
  `.riv`-кита. Правка любого — ADR и approve второго лида (PHASE0 §3).
- Заметки по внешним API — `docs/architecture/contracts/{lang-core,rive,llm}.md` (итоги проб M0).

## Потоки данных

```
текст (LLM / реплей) → core: lang-core (parser + runtime) → дерево элементов
  → компоненты → примитивы (VNode) → Yoga (+ Kit.tokens, Kit.measure) → Scene {key, primitive, rect, props}
  → web: пул артбордов Rive по ключу, пружина rect → пиксели
HostEvent {click | input | change | focus | blur} ← web (hit-test, скрытый <input>) → core.dispatch
```

Состояние живёт только в Core; hot-swap = новый `.riv`, те же ключи и props. Призраки — визуальный слой сцены,
дерево разбора и conformance их не видят (R-6).

## Решения

- ADR-0001 — решения фиксируем в ADR. ADR-0002 — тулчейн профиля ts.
- ADR-0003 — раскладка репо по профилю ts с модулями ТЗ; Vite с корнем в корне репо.
- ADR-0005 — зависимости Core (`lang-core`, `yoga-layout`, `marked`) и дополнения контракта v0: `PRIMITIVES`,
  `errors()`, `state()`, `CoreOptions`, `sceneProblems`, JSON-сцены; ключ призрака `x/~ghost`.

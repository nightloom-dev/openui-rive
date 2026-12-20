# Вехи

Веха = вертикальный срез, который можно запустить и посмотреть. Текущая — с `status: active`.
Статусы: planned · active · demo (ждёт гейтов) · done. Гейтов нет (`gates = false`): демо — сообщением `to:human`.
Сроки в UTC, деление — `docs/spec/PHASE0.md` §2, §6.

## M0: скелет, контракт и KIT.md v0, пробы, go/no-go Rive — status: active

- Эпик: openui_rive-ejy · срок 2026-12-17 22:00Z. Часть naezo (N1–N3) закрыта 2026-12-16; ждёт пробы Rive и LLM (unwinned).
- Цель: скелет по SPEC §3.4, контракт и `KIT.md` v0, пробы lang-core, Yoga, Rive, LLM.
- Сценарии: AC-0.1…AC-0.8. Закрыты naezo: AC-0.1, AC-0.2, AC-0.3, AC-0.8.
- Критерии демо: `scripts/verify` зелёный на main; `npm run dev` отдаёт песочницу; заметки
  `docs/architecture/contracts/{lang-core,rive,llm}.md`; go/no-go Rive сообщением людям.
- Как запустить демо (часть naezo): `npm i && npm run dev` — песочница на JSON-сценах контракта; `scripts/verify` —
  гейт с e2e AC-0.1 и AC-0.3; `npm run bench` — раскладка 300 узлов (~1,7 мс при пороге 4); `npm run gen-spec` —
  `spec/openui-library.json` (82 компонента); итог пробы lang-core — `docs/architecture/contracts/lang-core.md`.
- Итоги проб naezo: рантайм `lang-core` без фреймворка есть (`@openuidev/lang-core/runtime`), `Library` собирается из
  JSON без React и zod в нашем коде — ADR-0007 не нужен; позиции неразрешённых ссылок парсер не отдаёт (A-8).
- Новые допущения: A-1…A-13 (`docs/spec/ASSUMPTIONS.md`).
- Отчёт арх-аудита (2026-12-16, часть naezo: root, contract, core, debug, conformance):
  - `npm run arch`, `npm run lint` — 0 нарушений; тот же depcruise по `src playground tests kits` — 0.
  - Контракт = SPEC §4.1 дословно плюс разрешённое ADR-0005; playground берёт только `createCore` из `src/index.ts`
    и типы из `src/contracts`.
  - Оправданные расхождения сняты правкой документов: ARCHITECTURE (ADR-0004/0010/0012, kitgen; что ещё не готово —
    призраки, построчные патчи, L2), `docs/modules/{root,conformance,debug,core}.md`.
  - Не оправдано, заведено: `CoreOptions.library: unknown` → `LibrarySpec` в контракте (openui_rive-vio; закрыто: тип в src/contracts); нет `contracts/rive.md`, ADR-0004 всё ещё provisional (openui_rive-dag, unwinned).
  - Новые инварианты с машинной проверкой: INV-10 (Core и контракты без DOM, `node:`, zod, Rive), INV-11 (группы
    реестра не пересекаются, имена есть в спеке) — `tests/core/arch.test.ts`.
  - Людям: в OWNERS нет `tests/kits/` и `tests/playground/` — INV-1 их не защищает.

## M1: реплей Q4 насквозь на Rive, T1, призраки, раскладка — status: active

- Эпик: openui_rive-l9z · срок 2026-12-18 18:00Z
- Цель: реплей Q4 насквозь на Rive (Editorial серый), компоненты T1, призраки, раскладка Yoga.
- Сценарии: AC-4, AC-5, AC-7, AC-9, AC-11.
- Критерии демо: реплей Q4 проигрывается в песочнице на Rive, узлы не перемонтируются между чанками.
- Как запустить демо: —

## M2: ввод, hot-swap, тема 2, L1, 8 реплеев, бенчи, DOM-зеркало — status: planned

- Эпик: openui_rive-egl · срок 2026-12-19 08:00Z
- Цель: ввод, hot-swap, тема 2, conformance L1, 8 реплеев, бенчи, DOM-зеркало.
- Сценарии: AC-1, AC-10, AC-12…AC-20.
- Критерии демо: drop другого `.riv` посреди стрима сохраняет состояние; `npm run conformance` — N/N.
- Как запустить демо: —

## M3: freeze — status: planned

- Эпик: openui_rive-0et · срок 2026-12-20 04:00Z
- Цель: T3, L2, фокус, патчи, live BYOK, галерея, отчёт, npm-пакет, README, нативка (P2), темы 3–4.
- Сценарии: AC-2, AC-3, AC-6, AC-8, AC-21…AC-26.
- Критерии демо: полный e2e на main зелёный; публичная песочница работает без ключа.
- Как запустить демо: —

## M4: усиление по плану человека (`docs/spec/sources/UPGRADE_PLAN.md`) — status: active

- Эпик: openui_rive-b49. Все модули — naezo (unwinned вышел, тред openui_rive-wisp-xvb). Гейтов нет.
- Цель: WP-1…WP-6 плана — `ghosts: false`, полнота 82/82, пакет `openui-rive/web`, фаззер 100k+, стрим как вход State
  Machine, любой `.riv` → компонент OpenUI, Watch `.riv`, векторный `Chart` с морфом, X-Ray, 3-up, стена доказательств.
  WP-7 (нативное окно) — только после WP-1…WP-6.
- Порядок — волны плана §5, через зависимости в bd: решения (ADR-0013, ADR-0015 приняты; ADR-0014, ADR-0016, выбор по
  A-17) → Core и хост/киты → склейка и `openui-rive/web` → песочница.
- Сценарии: AC-28…AC-37, плюс AC-24, AC-25.
- Критерии демо: чеклист плана §6 — `scripts/verify` и `npm run fuzz` зелёные, ручной проход судьи без ключа на Pages.
- Только человек: дизайн трёх китов, `.rev` в Rive Editor и Marketplace, выбор по A-17, bench на Intel UHD 620, лендинг,
  видео, `npm publish`.
- Как запустить демо: —

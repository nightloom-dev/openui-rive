# INDEX: карта SPEC и sources

> Ссылка в карточке: `read: docs/spec/SPEC.md#5.4` (подраздел) или `#5.` (раздел целиком, с точкой). Модули — по
> `OWNERS` (с 2026-12-20 все — naezo). «все» — читают все модули. Расхождения — `CONFLICTS.md#R-<n>`, сценарии — `ACCEPTANCE.md#AC-<n>`.

## Разделы SPEC

| § | Тема | Модули |
| --- | --- | --- |
| 1.1 | продукт, вау-момент | все |
| 1.2 | трек, судьи, подача | все; root (README) |
| 1.3 | сроки UTC | все |
| 1.4 | критерии K1–K8 | все |
| 1.5 | P0–P3, не делаем, работа людей | все |
| 1.6 | термины | все |
| 2.1 | язык, `openuiLibrary`, `spec.json` | core, llm |
| 2.2 | API `lang-core` | core, conformance, llm |
| 2.3 | стриминг по спеке, призраки, патчи | core, playground |
| 2.4 | conformance L1/L2 | conformance, core |
| 3.1–3.2 | поток данных, ключевые решения | все |
| 3.3 | стек | все; root |
| 3.4 | раскладка репо ↔ ТЗ §5 | все; root |
| 4.1 | контракт `src/contracts` | все |
| 4.2–4.3 | `KIT.md`, props примитивов | kits, web, core |
| 5.1 | runtime | core |
| 5.2–5.3 | компоненты T1–T3, графики | core; kits, playground |
| 5.4 | раскладка Yoga, токены, measure | core, web |
| 5.5 | сцена, ключи, призраки | core, web |
| 5.6 | инкрементальные патчи | core, llm |
| 6.1 | host Rive | web |
| 6.2 | ввод, DOM-зеркало | web |
| 6.3 | кит, hot-swap, drop | web, kits |
| 6.4 | темы | kits |
| 6.5 | цельные артборды (P3) | web, core, kits |
| 7.1 | LLM, BYOK | llm |
| 7.2 | реплеи, 8 сценариев | llm, playground, core |
| 7.3 | UI песочницы, галерея, отчёт | playground |
| 8. | conformance, фокус, уровни тестов | conformance; все |
| 9. | нативное окно (P2) | native |
| 10. | пробы M0, спайк S1–S8 | все |
| 11. | видео, DoD подачи | root, playground |
| 12. | риски | все |
| 13. | деление ТЗ §9 (справка) | лиды |

## Sources (`docs/spec/sources/`)

| Файл | Что там | Модули |
| --- | --- | --- |
| `TZ.md` | исходное ТЗ, всё перенесено в SPEC | лиды |
| `IDEA.md` | идея, темы, раскадровка видео | лиды, kits |
| `research/README.md` | правила хакатона, треки, судьи | лиды |
| `research/openui/language.md` | спека языка 1.0: §2 модель, §4 стриминг, §5 state, §6 actions, §7 editing, §8 ошибки, App. B | core, conformance |
| `research/openui/prompt.md` | LibrarySpec, промпт, §6.4 edit mode, §7 протокол сообщений | core, llm |
| `research/openui/overview.md` | обзор фич 1.0 | по нужде |
| `research/openui/conformance-fixtures-README.md` | формат фикстур, правила сравнения | conformance |
| `research/openui/openui-docs-index.txt` | оглавление openui.com | все |
| `research/openui/openui-docs-full.txt` | все доки, 1,1 МБ — только `rg`: `createStreamingParser`, `ParseResult`, `svelte-lang`, `genui-lib`, `toolProvider` | core, llm |

## План M4 (`sources/UPGRADE_PLAN.md`, человек, 2026-12-19)

Ссылка: `read: docs/spec/sources/UPGRADE_PLAN.md#4.3.2` (подраздел) или `#WP-3` (пакет целиком). Скоуп и что
режем — §1; решения до кода (ADR, контракт, kitgen ↔ Rive Editor) — §2; спайки — §3; волны — §5; DoD — §6.

| Пакет | Суть | Модули |
| --- | --- | --- |
| WP-1 (4.1.x) | 82/82, `ghosts: false`, ввод, пакет `openui-rive/web`, фаззер 100k+, «стена доказательств» | core, web, root, playground |
| WP-2 (4.2.x) | Stream/Query/Mutation — входы State Machine, `justPatched`, GPU reveal | web, core |
| WP-3 (4.3.x) | любой `.riv` → `LibrarySpec` → компонент без кода, демо-компоненты | web, core, kits |
| WP-4 | Rive Editor ⇄ live OpenUI: `.rev`, watch `.riv` | kits, playground |
| WP-5 (4.5.x) | `Chart` с морфом Bar ↔ Line, 3 разных кита, Rive Audio | core, kits |
| WP-6 (4.6.x) | Playground, Stream X-Ray, 3-up, лендинг, видео | playground, root |
| WP-7 | нативное окно — только после WP-1…6 | native |

Не в sources (R-5): `research/leaderboard.{md,json}`, `research/ideator-vocab.md` — конкуренты и генератор идей,
агентам не нужны.

## По модулям

| Модуль | Читать первым |
| --- | --- |
| root | 3.3, 3.4, 1.3, 11. |
| contract | 4.1, 3.2, 5.5 |
| core | 2.1–2.3, 5., 4.1, 4.3; language.md §2–§4, §7, §8 |
| debug | 4.1 |
| conformance | 2.4, 8.; conformance-fixtures-README, language.md App. B |
| web | 6.1–6.3, 4., 5.5, 10. |
| kits | 4.2, 4.3, 6.4, 6.5 |
| playground | 7.2, 7.3, 1.4, 10. |
| llm | 7.1, 7.2, 2.2, 5.6; prompt.md §4, §6 |
| native | 9., 6.1, 4.1 |

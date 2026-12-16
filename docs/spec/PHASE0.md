# Фаза 0 и старт: openui-rive

Задание лидам `naezo` и `unwinned` от людей. ТЗ сведено: `docs/spec/{SPEC,BRIEF,INDEX,ACCEPTANCE,CONFLICTS}.md`,
исходники — `docs/spec/sources/`. Читать BRIEF, дальше — разделы по INDEX. Исходные допущения стоят в SPEC с
пометкой «(допущение)»; в `ASSUMPTIONS.md` — только новые. Режим хакатона: `gates = false`.

## 1. Модули и OWNERS

Раскладка — механика профиля ts с модулями ТЗ (SPEC §3.4, R-7). `verify` считает чужим любой путь под путём
соседа, поэтому пути не вкладываются. В `scripts/` лежат файлы Longhaul (`verify`, `hydrate`, `bd`, `land` — не
трогать), поэтому наши скрипты перечислены пофайлово.

```
root         naezo     tsconfig.json eslint.config.js vite.config.ts vitest.config.ts playwright.config.ts .longhaul/verify.toml .github/ src/index.ts README.md
contract     naezo     src/contracts/
core         naezo     src/modules/core/ tests/core/ spec/ scripts/gen-spec.sh
debug        naezo     src/modules/debug/
conformance  naezo     tests/conformance/
web          unwinned  src/modules/web/ tests/web/
llm          unwinned  src/modules/llm/ tests/llm/ scripts/record.ts
playground   unwinned  playground/
kits         unwinned  kits/ scripts/kit-lint.ts
native       unwinned  native/
```

Общие: `package.json` и `package-lock.json` (зависимость добавляет лид своей машины вместе с ADR и строкой в
`deps.allow`; все npm-скрипты — `dev`, `build`, `preview`, `conformance`, `bench`, `kit-lint`, `record`,
`gen-spec` — naezo заводит в N1), `e2e/` (каждый лид пишет спеки своих AC, см. §6), `docs/`, `.env.example`,
`.gitignore`. Номера ADR: naezo — нечётные с 0003, unwinned — чётные с 0004. План M0: naezo — 0003 раскладка и
модули, 0005 зависимости Core и дополнения контракта, 0007 адаптер runtime (если нужен, R-12); unwinned — 0004
рантайм Rive по итогам проб, 0006 `KIT.md` v0 и `kit-lint`, 0008 нативка вне `verify` (R-3), 0010 провайдер LLM.

## 2. Деление агентской работы

Оценка — агент-часы (ач): сессии воркеров с ревью, без работы лида; для кода ач ≈ часам ТЗ §9. Ручная работа
людей — отдельно, §7.

| # | Кусок | Модуль | Веха | ач |
| --- | --- | --- | --- | --- |
| N1 | Перестройка под SPEC §3.4: модули, Vite (dev, build, lib), npm-скрипты, `verify.toml` (`gates = false`, build = `tsc` + `vite build`, шаг `kits` при `kits/*.riv`), webServer Playwright, workflow деплоя (лид, `.github/`) | root | M0 | 3 |
| N2 | Контракт v0 (SPEC §4.1 + дополнения), JSON-сцены, отладочный canvas2d (AC-0.8) | contract, debug | M0 | 2 |
| N3 | Пробы `lang-core` и Yoga, `gen-spec.sh`, `lang-core.md` (AC-0.2, AC-0.3) | core | M0 | 2 |
| N4 | Runtime: парсер, store, выражения, действия, Query/Mutation, ошибки после конца, `onHostAction` | core | M1 | 5 |
| N5 | Раскладка Yoga, токены, заглушка `measure`, bench (AC-7) | core | M1 | 4 |
| N6 | Сцена: ключи, призраки, `strict`, enter/exit, stagger, `focusedKey` (AC-4) | core | M1 | 4 |
| N7 | Компоненты T1 + 12 из `library.json` фикстур, Markdown, BarChart (AC-5) | core | M1 | 5 |
| N8 | Conformance L1, вендоринг фикстур, отчёт JSON (AC-1) | conformance | M2 | 3 |
| N9 | Компоненты T2: поля форм, графики (`Segment`, `Dot`, `Arc`), Callout, Tag, Divider, Progress, Number | core | M2 | 5 |
| N10 | Компоненты T3 и `Fallback`, устойчивость (AC-6) | core | M3 | 5 |
| N11 | L2 и `focus.test` (AC-2, AC-3) | conformance | M3 | 2 |
| N12 | `applyPatch`: построчный и финальный merge (AC-8) | core | M3 | 1,5 |
| N13 | npm-пакет: lib-сборка, `exports`, типы, smoke (AC-24); README (AC-25) | root | M3 | 1,5 |
| U1 | `KIT.md` v0 (вместе с человеком), `kit-lint` (AC-15) | kits | M0 | 2 |
| U2 | Пробы Rive S1–S6, S8: `playground/probe/`, WebGL2 в CI (AC-0.4…AC-0.6) | playground | M0 | 4 |
| U3 | Проба LLM, `record.ts --probe` (AC-0.7) | llm | M0 | 1 |
| U4 | Host: canvas, DPR, цикл кадра, пул, diff, `Fit.layout`, трансформы, clip, округление, скролл, пружина (AC-9, AC-11, AC-19) | web | M1 | 7 |
| U5 | Кит-лоадер: база + активный, токены, `measure`, фолбэк по примитиву | web | M1 | 2,5 |
| U6 | Песочница v0: плеер реплеев, скорость, колонка исходника, панель ошибок, темы, `strict`; fake Core на JSON-сценах | playground | M1 | 2 |
| U7 | `record.ts`, промпты 8 сценариев, запись реплеев (нужны ключ и `spec.json` из N3) | llm | M1 | 2 |
| U8 | Ввод: hit-test, pointer → SM, `HostEvent`, drag слайдера, скрытый input (AC-16, AC-17) | web | M2 | 3 |
| U9 | Hot-swap, drag-and-drop, тост, замер (AC-13, AC-14) | web | M2 | 1,5 |
| U10 | DOM-зеркало (AC-18) | web | M2 | 2 |
| U11 | Оверлей и бенчи: fps, сцена 300 узлов, время swap и первого призрака (AC-10, AC-12) | playground | M2 | 1,5 |
| U12 | Live BYOK, режим патчей в UI, `@ToAssistant` → новый ход (AC-21, AC-8) | llm | M3 | 2,5 |
| U13 | Галерея и страница отчёта (AC-22) | playground | M3 | 2 |
| U14 | Нативное окно с `core-cli`, таймбокс (AC-26) | native | M3 | 7 |

| Половина | M0 | M1 | M2 | M3 | Итого |
| --- | --- | --- | --- | --- | --- |
| naezo: root, contract, core, debug, conformance | 7 | 18 | 8 | 10 | **43** |
| unwinned: web, kits, playground, llm, native | 7 | 13,5 | 8 | 11,5 | **40** |

По ТЗ §9 агентская часть B — около 28 ач против ~50 у A: кит, темы и видео — ручная работа (R-2, R-1).
Поэтому от A к unwinned ушли UI песочницы, LLM-клиент и запись реплеев: им хватает контракта `Core`, они рядом
с хостом и тем, что видит судья. Граница: **naezo — «текст → сцена»**: библиотека без DOM, её корректность
(conformance), пакет и сборка; **unwinned — «сцена → пиксели» и всё, что судья видит и трогает**: Rive, ввод,
киты, песочница, LLM, нативка. Стыки — `src/contracts`, `KIT.md`, `spec/openui-library.json`,
`playground/streams/*.jsonl`, отчёт `tests/conformance/report.json`.

P3, вне итога: U15 выбор цельного артборда и VM-списки (unwinned, web, 2,5 ач, начинать с него); N14 маппинг
props → VM и размеры для Yoga (naezo, core, ~0,5 ач на компонент); U16 Monid (llm, ~1,5 ач, только если R-15
«да»). При no-go нативки unwinned берёт U15 и баги из e2e; T3 остаётся у naezo (R-9).

## 3. Контракт `src/contracts` и `KIT.md`

- `src/contracts/` (ТЗ `src/contract.ts`) и `src/contracts/fixtures/` — владелец **naezo**. Изменение экспортов —
  ADR naezo и approve лида unwinned в PR; unwinned просит правку задачей на naezo и сообщением. Путь закрыт
  воркерам профилем — правит только лид.
- `kits/KIT.md` — владелец **unwinned**. Изменение (артборды, VM, props, триггеры, размеры цельных артбордов) — PR
  с approve лида naezo: от этого зависят компоненты. Новый prop примитива — сначала `KIT.md`, потом компоненты.
- Approve второго лида — комментарий `approve <sha>` в PR или в треде bd; без него `land` не запускать.
- Только машинами владельца меняются: `spec/openui-library.json` (naezo, только через `gen-spec.sh`), реплеи
  `playground/streams/` (unwinned), отчёт conformance (naezo). Вторая сторона их только читает.

## 4. Параллельный старт и моки

- **JSON-сцены** (N2): 4+ сцены руками в первые часы M0 — стрим с призраками, 300 узлов, форма с Input и Slider,
  график. Хост и песочница работают на них до готовности Core; после N6 сцены перегенерирует Core.
- **Отладочный canvas2d** (N2): Core проверяется прямоугольниками с подписями, без Rive и без кита.
- **Заглушка кита** (N5): токены по умолчанию и `measure` на `canvas.measureText`; ею пользуются Core, L1 и L2.
- **Fake Core** (U6): реализует `Core` из контракта, проигрывает последовательность JSON-сцен по таймеру —
  песочница, ввод и hot-swap пишутся до N4–N7.
- **Пробный `.riv`** от человека (H1), затем Editorial серыми коробками (H4); до H1 пробы S1/S6 — на любом
  публичном `.riv` (допущение).
- **LLM-фикстура** `playground/streams/probe.jsonl` (AC-0.7) — для Core и песочницы до записи 8 реплеев.

## 5. M0 и первые шаги

M0 заканчивается **2026-12-17 22:00Z** (go/no-go Rive). Часть naezo (N1–N3) — до 2026-12-17 08:00Z; контракт v0 и
`KIT.md` v0 заморожены в первые 3 ч M0, не позже 2026-12-17 08:00Z. Done M0: AC-0.1…AC-0.8, ADR из §1, заметки
`docs/architecture/contracts/{lang-core,rive,llm}.md`, сообщение людям с go/no-go.

**naezo:**
1. ADR-0003 (раскладка), `OWNERS` из §1, N1 — `scripts/verify` зелёный (AC-0.1).
2. N2: контракт v0 и JSON-сцены — PR, сообщение `to:unwinned` на approve; заморозка.
3. N3: пробы `lang-core` и Yoga. Нет позиций неразрешённых ссылок (R-6) или публичного runtime (R-12) —
   сообщение `to:human` и ADR-0007.
4. `plan-milestone`: эпики M0–M3 (общие, сначала `bd list -t epic`), задачи N4–N7 с зависимостью от N2.

**unwinned:**
1. Сразу `to:human` (`human:unwinned`, срок — 3 ч): пробный `.riv` по черновику `KIT.md` (артборды `Surface`,
   `Text`, `Button` на Layouts, VM, `SM`, `enter`/`exit`, `hover`/`pressed`; второй файл другого цвета), тариф без
   заставки (S7). Ключ LLM — до конца M0 (R-19).
2. U1: `KIT.md` v0 → PR, approve naezo.
3. U2: стенд проб и Playwright с WebGL2 в CI; U3 — когда есть ключ.
4. Итоги проб → ADR-0004, `rive.md`; до 2026-12-17 22:00Z `to:human` с go/no-go (провал S2 — R-11).
5. Задачи M1 (U4–U7) против JSON-сцен и fake Core, не дожидаясь проб.

## 6. Вехи

| Веха | Срок (UTC) | Суть | Приёмка |
| --- | --- | --- | --- |
| M0 | 2026-12-17 22:00Z | скелет, контракт и `KIT.md` v0, пробы, go/no-go Rive | AC-0.1…AC-0.8 |
| M1 | 2026-12-18 18:00Z | реплей Q4 насквозь на Rive (Editorial серый), T1, призраки, раскладка | AC-4, AC-5, AC-7, AC-9, AC-11 |
| M2 | 2026-12-19 08:00Z | ввод, hot-swap, тема 2, L1, 8 реплеев, бенчи, DOM-зеркало | AC-1, AC-10, AC-12…AC-20 |
| M3 | 2026-12-20 04:00Z, freeze | T3, L2, фокус, патчи, live, галерея, отчёт, пакет, README, нативка, темы 3–4 | AC-2, AC-3, AC-6, AC-8, AC-21…AC-26 |

e2e пишет лид машины, чей модуль сценарий проверяет: naezo — AC-0.1…AC-0.3, AC-0.8, AC-1…AC-8, AC-23…AC-25;
unwinned — AC-0.4…AC-0.7, AC-9…AC-22, AC-26, AC-27. P3 (AC-27) — сразу после своих P0–P1, без вехи.

`gates = false`: вехи без гейтов людей, демо — сообщением `to:human` с инструкцией запуска; задачи следующей
вехи ждут только свои зависимости, а не закрытия вехи у соседа (R-10). Нужно что-то от людей или соседа — задачу
в `blocked` с сообщением и дальше против мока. После freeze — только багфиксы до 2026-12-21 04:00Z: полный e2e
на `main`, затем `to:human` «готово к подаче». Жёсткий дедлайн — 2026-12-21 07:59Z.

## 7. Только люди

| # | Кто | Что | Срок (UTC) | ч |
| --- | --- | --- | --- | --- |
| H1 | unwinned | пробный `.riv` (§5) | M0 + 3 ч | 1,5 |
| H2 | unwinned | тариф Rive без заставки, проверка экспорта (S7, AC-0.6) | 2026-12-17 22:00Z | 0,5 |
| H3 | unwinned | `KIT.md` v0 — реализуемо ли в редакторе | M0 + 3 ч | 0,5 |
| H4 | unwinned | Editorial: ~21 примитив серыми коробками с VM и SM, затем стиль и моушн | 2026-12-18 04:00Z / M2 | 10 |
| H5 | unwinned | тема 2 (P0); темы 3–4 (P1, тема 4 режется первой) | M2 / M3 | 9 |
| H6 | unwinned | ручные проверки: fps (AC-0.4, AC-12), пробы (AC-0.5), моушн тем (AC-13), нативка (AC-26) | по вехам | 1,5 |
| H7 | unwinned | демо вех, ответы `to:human` | M0–M3 | 2 |
| H8 | unwinned | P3: цельные артборды базы (~1–1,5 на компонент, 6–8 на демо-набор), темы 2–4 и `Backdrop`/`Overlay` (2–3 на тему) | после P0–P1 | сверх |
| H9 | naezo | ключ LLM в `.env` машины unwinned (R-19); Monid — если R-15 | конец M0 | 0,25 |
| H10 | naezo, unwinned | решения по CONFLICTS (R-6 — до M1), `OWNERS` | M0 | 0,5 |
| H11 | naezo | ручные проверки: live с ключом (AC-21), чистая машина и публичная ссылка (AC-23), README (AC-25) | M3 — подача | 1,5 |
| H12 | naezo | видео ~60 с по SPEC §11.1: запись, монтаж, YouTube/Loom | 2026-12-21 02:00Z | 4 |
| H13 | naezo | репо публичное и Pages (к 2026-12-20 04:00Z); `npm publish`, форма burnthechat.com (team lead), пост X/LinkedIn с `@openuidev`, ссылкой на build и отметкой unwinned; проверка integrations и лидерборда (R-17) | 2026-12-21 04:00Z | 2 |
| H14 | naezo | демо вех, ответы `to:human` | M0–M3 | 2 |

Итого: unwinned ~25 ч (+P3), naezo ~10 ч (без видео ~6, R-1). Узкое место — Rive-работа unwinned: Editorial
серыми коробками к 2026-12-18 04:00Z нужен для M1. При перегрузе тему 4 режем (SPEC §12) или её берёт naezo.

## 8. Нужно от людей до конца M0

1. Подтвердить `CONFLICTS.md` (роли и team lead R-1, призраки R-6, деление R-9, даты R-10) и `OWNERS`.
2. Пробный `.riv` и тариф Rive (H1, H2).
3. Ключ LLM в `.env` машины unwinned (R-19).
4. Репозиторий и доступы обеим машинам; приватный до freeze — ок (R-4).
5. Monid: да или нет — к 2026-12-19 08:00Z (R-15).

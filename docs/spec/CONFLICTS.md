# CONFLICTS: расхождения, неизвестные, работа не для агентов

> Ссылки — `файл:строка` в `docs/spec/sources/`. Решение по умолчанию уже внесено в `SPEC.md` (метка `⚠ R-<n>`).
> Правило: в технике побеждает `TZ.md`, в спеке языка — `research/openui/language.md`. Решение меняет человек —
> правкой SPEC; лиды по R-пунктам не спорят, а пишут `to:human`.

### R-1 Кто из людей A, кто B; team lead; ручная нагрузка
- TZ.md:9 — роли «A — Core & Platform», «B — Rive & Motion» без имён; TZ.md:434 — форму подаёт team lead, второй
  указан в описании; research/README.md:60 — приз получает team lead. TZ.md:414 — видео делает B.
- Машины Longhaul — ровно `naezo` и `unwinned`.
- **Решение:** A = `naezo`, B = `unwinned`; машина и человек совпадают. Team lead (форма, пост, npm) — `naezo`.
  Видео переходит от B к `naezo`: у `unwinned` и так ~25 ч ручной работы в Rive (R-2), у `naezo` ~6 ч без видео.
  Если `unwinned` захочет делать видео сам — меняется только PHASE0 §7.

### R-2 `.riv` делаются только в редакторе Rive — работа людей
- TZ.md:131 — `kits/` хранит исходники `.rev` и экспорт `.riv`; TZ.md:408, :412 — кит Editorial и темы 2–4 рисует B;
  IDEA.md:34 — дизайнер открывает кит в редакторе Rive; IDEA.md:93–94 — экспорт на бесплатном плане с заставкой.
- Проверено локально: в `research/` и на машине нет ни доков Rive, ни `@rive-app/*`, ни `rive-runtime`, ни одного
  `.riv`. Подтвердить программное создание `.riv` нечем. По знаниям агента (не проверено): `.riv` — бинарный
  экспорт GUI-редактора; `rive-runtime` открыт и описывает формат для чтения, официального API записи нет;
  самописный сериализатор с View Models, State Machines и Layouts — отдельный проект с высоким риском.
- Варианты: (а) все `.riv` и `.rev` делает человек; (б) агенты пишут генератор `.riv` по определениям рантайма;
  (в) агенты пишут генератор `.rev`.
- **Решение:** (а). Человек `unwinned`: пробный `.riv` для проб M0 (в первые 3 ч M0), тариф без заставки (S7),
  Editorial серыми коробками к 2026-12-18 04:00Z и в стиле к M2, тема 2 к M2, темы 3–4 к freeze, P3-артборды.
  Агенты: `KIT.md`, `kit-lint` (сверка `.riv` с `KIT.md`), запасной `measure`, код хоста и кит-лоадера, моки
  без `.riv`. Файлы в репо кладёт лид `unwinned` веткой `lead/kits-…` после зелёного `kit-lint`. Деление
  агентской работы пересчитано (PHASE0 §2), ручная — отдельно (PHASE0 §7).

### R-3 Нативное окно C++ (P2) в профиле ts
- TZ.md:51, :107, :336–341 — C++17, `rive-runtime` (submodule), GLFW, таймбокс 1 день, go/no-go 2026-12-20 04:00Z (Dec 19 20:00 PT).
- Профиль ts: `scripts/verify` гоняет только npm (build, lint, arch, test, e2e); `deps.allow` сверяет только
  `package.json`/`Cargo.toml`; окно без дисплея агент проверить не может; сборка `rive-runtime` тяжёлая.
- Варианты: (а) шаг `native` в `verify` — медленно и красно у всех; (б) `native/` вне `verify`: своя сборка,
  ADR на C++-зависимости, ручная приёмка; (в) вырезать P2 из плана агентов.
- **Решение:** (б). Модуль `native` у `unwinned`, задача после закрытия своих P0–P1 (веха M3), таймбокс 7 ач;
  `core-cli` (Node, NDJSON) — в том же модуле. Флаг `--screenshot out.png` для проверки без окна (допущение).
  Приёмка — человек `unwinned` на своей машине. Go/no-go — 2026-12-20 04:00Z; no-go — вырезаем из видео и README,
  время уходит на P3.

### R-4 Подача и публикация — руками людей, вне Longhaul
- TZ.md:39–40, :399 (A12), :414 (B9), :466–473 (DoD); research/README.md:42–61 (форма, пост, правила).
- Агент не может: снять и смонтировать видео, войти на burnthechat.com по email-коду, написать пост от имени
  человека, публиковать npm с токеном, сделать репо публичным и включить Pages (настройки репо).
- **Решение:** в Longhaul только код: README, сборка npm-пакета (`npm pack` проходит), сборка статики и
  workflow деплоя (лид `naezo`, `.github/` воркерам закрыт). Люди: видео, пост, форма, `npm publish`, публичность
  репо и Pages, проверка ссылок после деплоя. Деплой — GitHub Pages; на бесплатном плане GitHub Pages только у
  публичного репо (допущение) — репо открываем к freeze 2026-12-20 04:00Z, до этого — `npm run build && npm run
  preview` локально. Альтернатива — Vercel под аккаунтом человека. Список и часы — PHASE0 §7.

### R-5 Что класть в `docs/spec/sources/`
- Исходники: `TZ.md`, `IDEA.md`, `research/README.md`, `research/openui/*`, `research/leaderboard.{md,json}`,
  `research/ideator-vocab.md`.
- **Решение:** структура как у исходников, чтобы ссылки в `TZ.md` работали:
  `TZ.md`, `IDEA.md`, `research/README.md`, `research/openui/{language,prompt,overview}.md`,
  `research/openui/conformance-fixtures-README.md`, `research/openui/openui-docs-index.txt`,
  `research/openui/openui-docs-full.txt` (1,1 МБ, только grep). Не кладём `leaderboard.md`, `leaderboard.json`
  (конкуренты, нужны людям для позиционирования) и `ideator-vocab.md` (генератор идей): агентам они ничего не
  дают, факты из них (Rive не занят) — в SPEC §1.2. Ссылки на них из `research/README.md` будут битыми — норма.
- Сборка (человек): `S=$(mktemp -d); cd /data/Code/Team/mac_hackathon && cp TZ.md IDEA.md $S/ && mkdir -p
  $S/research && cp -r research/README.md research/openui $S/research/`, затем `longhaul init … --profile ts
  --spec prepared/SPEC.md --sources $S` и копия `prepared/{BRIEF,INDEX,ACCEPTANCE,CONFLICTS,PHASE0}.md` в
  `docs/spec/`.

### R-6 Призрачные слоты против «no placeholders» спеки
- TZ.md:271–274, IDEA.md:45, :71 — неразрешённая ссылка видна как пульсирующий призрак, главная фишка стриминга.
- research/openui/language.md:334 — неразрешённый элемент массива «not shown as a hole or skeleton»; :223 — в
  позиции компонента «renders nothing»; :579 — клиент MAY управлять темпом визуального появления.
- Плюс неизвестное: `ParseResult` отдаёт имена `meta.unresolved`, но не позиции слотов (AC-0.2).
- Варианты: (а) призраки как в ТЗ; (б) призраки только визуальным слоем, с режимом `strict`; (в) один призрак у
  pending-statement вместо призраков на каждую ссылку; (г) без призраков.
- **Решение:** (б): дерево разбора и conformance без изменений, призраки строит сцена (`ghosts` по
  умолчанию `false` — A-15, ADR-0013; в песочнице переключатель «Show unresolved slots (diagnostic)»),
  L1/L2 и переключатель `strict` — без них. В README честно: отступление от §4 п.5 ради
  наглядности, режим `strict` есть. Если позиций слотов не получить — (в). Окончательно решают люди до M1.

### R-7 Раскладка ТЗ §5 против профиля ts
- TZ.md:111–137 — `src/contract.ts`, `src/core/`, `src/web/`, `src/debug/`, `conformance/`, `scripts/record.ts`.
- Профиль ts: контракты — `src/contracts/` (воркерам закрыт), модули — `src/modules/<m>/`, dependency-cruiser
  запрещает импорт модуля мимо контрактов; vitest берёт только `src/**` и `tests/**`; в `scripts/` лежат файлы
  Longhaul.
- Варианты: (а) раскладка ТЗ + переписать правила depcruise, vitest и защищённые пути (ADR, конфиги профиля);
  (б) механика профиля с модулями ТЗ.
- **Решение:** (б), таблица соответствия — SPEC §3.4. `src/contract.ts` → `src/contracts/index.ts`, conformance —
  в `tests/conformance/`, наши скрипты в `OWNERS` пофайлово. Перестройка — задача M0 (PHASE0 N1), ADR-0003.

### R-8 Git submodules
- TZ.md:134 — фикстуры `thesysdev/openui` submodule со sparse checkout; TZ.md:107, :338 — `rive-runtime` submodule.
- Longhaul ведёт воркеров в git worktree, `.github/` воркерам закрыт: submodule надо инициализировать в каждой
  worktree и в CI; `npm i` их не тянет (K8).
- **Решение:** фикстуры вендорим копией `spec/fixtures/1.0` в `tests/conformance/fixtures/1.0/` на зафиксированном
  коммите (коммит и лицензия — в `SOURCE.md` рядом; лицензию проверить в M0). `rive-runtime` и GLFW для нативки
  скачивает скрипт `native/fetch-deps.sh` в игнорируемую папку.

### R-9 Деление работы: люди по ТЗ против агентов по машинам
- TZ.md:382–428 — 51 ч A и 52,5 ч B, но у B 23 ч — ручная работа в Rive и видео (R-2, R-1). TZ.md:417 — если
  нативка не взлетела, B помогает A с T3; по `OWNERS` чужой модуль не трогаем.
- **Решение:** агентская работа ≈ поровну: `naezo` ~43 ач (root, contract, core, debug, conformance), `unwinned`
  ~40 ач (web, kits, playground, llm, native). От A к `unwinned` ушли UI песочницы, LLM и запись реплеев — им
  достаточно контракта `Core`. При no-go нативки `unwinned` берёт P3 (выбор цельных артбордов, VM-списки), T3
  остаётся у `naezo`. Подробно — PHASE0 §2.

### R-10 Время и вехи
- TZ.md:8, :365, :438–446 — всё в PT, план по дням начинается 2026-12-16 (PT); момент `longhaul init` неизвестен.
- **Решение:** всё в UTC (SPEC §1.3). Контракт v0 — первые 3 ч M0, не позже 2026-12-17 08:00Z; M0 = go/no-go Rive
  2026-12-17 22:00Z; M1 2026-12-18 18:00Z; M2 2026-12-19 08:00Z; M3 = freeze 2026-12-20 04:00Z. `gates = false`:
  задачи следующей вехи не ждут закрытия вехи у соседа, ждут только свои зависимости. После freeze — только
  багфиксы; `.riv`-полировка людьми — до 2026-12-20 20:00Z (код не меняется). Подача — до 2026-12-21 04:00Z.

### R-11 API Rive не подтверждены; план Б не описан
- TZ.md:101, :286–289, :295, :305, :352 — `@rive-app/webgl2-advanced`, `artboardByName`, VM instances, `Fit.layout`,
  `sm.pointerDown`, чтение высоты текста, списки VM и привязка вершин. Локальных доков Rive нет (R-2).
- IDEA.md:92 — при провале «немедленный переход на план Б (`openui-unreal`)», содержания плана Б в источниках нет.
- **Решение:** имена API в SPEC — только из ТЗ, каждое проверяет проба M0 (AC-0.4…AC-0.6); итог пробы — ADR
  `unwinned`, после него API фиксируется в `docs/architecture/contracts/rive.md`. Провал S2 — `to:human`, задачи,
  зависящие от Rive, в `deferred`; Core не зависит от Rive и идёт дальше. План Б решают люди.

### R-12 Renderer runtime `lang-core` без публичного описания
- TZ.md:237 — повторить адаптер `svelte-lang` без фреймворка; доки описывают парсер, `mergeStatements`,
  `generateSystemPrompt`, но не framework-free API runtime (store, evaluate, dispatch).
- research/README.md:159 — раннер interactions `lang-core/src/runtime/renderer/__tests__/...test.ts`;
  conformance-fixtures-README.md:64 — `react-lang/src/__tests__/conformance.interactions.test.tsx`.
- **Решение:** проба AC-0.2 в первые часы M0: экспорты пакета, исходник `svelte-lang`, фактический раннер
  interactions → `docs/architecture/contracts/lang-core.md` и ADR `naezo`. Если runtime не экспортирован —
  минимальный адаптер по исходнику `svelte-lang` (лицензию проверить) внутри `core`.

### R-13 Генерация `spec.json` и React
- TZ.md:235 — React нужен в devDependencies для генерации; TZ.md:59 — React нигде в рантайме;
  research/README.md:100 — «ещё одно React-приложение» не засчитывается.
- **Решение:** `scripts/gen-spec.sh` ставит `@openuidev/cli` и `@openuidev/react-ui` во временную папку через
  `npx`, пишет `spec/openui-library.json`, JSON коммитится. В `package.json` React нет совсем, ADR на них не нужен.

### R-14 Объём: ТЗ против IDEA; сколько компонентов
- IDEA.md:44, :104–109 — L1 + L2, ~82 компонента, 4 темы, нативное демо обязательны. TZ.md:33–57 — L2, темы 3–4,
  все компоненты — P1; нативка — P2.
- TZ.md:24 «~82»; research/README.md:160 — у сильных подач «82», «86–108».
- **Решение:** приоритеты ТЗ. Число компонентов — сколько в сгенерированном `spec.json`; K3 P1 = «все из
  `spec.json`», в README — честный список.

### R-15 Monid (P2)
- TZ.md:52; IDEA.md:80–83 — опциональный сценарий `Query` через Monid в песочнице, флажок Best Use of Monid
  ($1,500). Нужен аккаунт Monid ($10 кредитов) — от человека.
- **Решение:** не планируем до закрытия P1. Люди решают к 2026-12-19 08:00Z; если да — задача `unwinned` (llm,
  ~1,5 ач) и ключ Monid в `.env`.

### R-16 Проверки, которые агент не сделает
- TZ.md:26 (K5: 60 fps на ноутбуке уровня M1), :28 (K7: ручная проверка), :29 (K8: установка < 2 мин у судьи),
  IDEA.md:95–96 (качество моушна), нативное окно.
- **Решение:** в ACCEPTANCE помечены «ручная»; e2e дают числа как ориентир. Люди делают проверки по PHASE0 §7
  на своём ноутбуке (ноутбук «уровня M1» — допущение: любой с сопоставимым GPU).

### R-17 Засчитают ли Rive как «свой стек»
- research/README.md:96–102 — нужен «настоящий нативный UI этого стека», занятые стеки не засчитываются.
  Рендер в браузере идёт на canvas, судья может счесть это вебом.
- **Решение:** агентам не решить. В README и видео: стек — Rive runtime (Rive Renderer), React нет; DOM-зеркало,
  нативное окно (если go). Люди перед подачей проверяют integrations и лидерборд на коллизию.

### R-18 Пороги времени K4–K6 в CI
- K4 (< 100 мс), K5 (60 fps), K6 (< 150 мс) зависят от железа; CI без GPU, WebGL2 в headless — программный.
- **Решение:** e2e в CI проверяют поведение и пишут числа в лог; пороги ×3 (допущение). Строгие пороги — локально
  (`npm run bench`) и вручную (R-16). Если Rive в headless не работает (AC-0.4) — e2e хоста только локально.

### R-19 LLM: провайдер, ключ, CORS
- TZ.md:105 — любая модель, по умолчанию `claude-sonnet-5-5`, BYOK; TZ.md:323 — ключ в памяти вкладки, запрос из
  браузера к провайдеру; research/README.md:233, :235, :242 — OpenUI Gateway (3000 вызовов), Nebius ($50), BYOK.
- Запись 8 реплеев (`scripts/record.ts`) идёт на машине `unwinned` и требует ключа.
- **Решение:** ключ провайдера по выбору людей кладут в `.env` машины `unwinned` (не коммитится) до конца M0.
  Модель по умолчанию — из ТЗ, фактический id и прямой доступ из браузера (CORS) проверяет AC-0.7. Песочница
  без ключа работает на реплеях.

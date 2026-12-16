# ТЗ: openui_rive

> Меняет только человек.

# SPEC: openui-rive

> Сведённое ТЗ. Исходники — `docs/spec/sources/`: `TZ.md` (технический источник правды), `IDEA.md`
> (идея, позиционирование, видео), `research/README.md` (правила хакатона), `research/openui/*` (спека OpenUI
> Lang 1.0 и доки). `⚠ R-<n>` — источники расходятся или есть неизвестное, решение по умолчанию уже здесь, детали —
> `CONFLICTS.md`. «(допущение)» — решения, которого в источниках нет. API Rive в локальных источниках не
> подтверждены: всё про Rive — из `TZ.md` и проверяется пробами M0 (§10). Ссылка из карточки:
> `read: docs/spec/SPEC.md#5.4` (подраздел) или `#5.` (раздел целиком). Время — UTC, PT = UTC−8.

## 1. Продукт и рамки

### 1.1 Что делаем

`openui-rive` — рендерер OpenUI Lang 1.0 на Rive. Принимает поток OpenUI Lang и рисует его через Rive Renderer:
WASM/WebGL2 в браузере, C++ в нативном окне (P2). Внешний вид, анимации и физика берутся из `.riv`-кита; кит
меняется на лету без потери состояния. Модель пишет структуру, данные и логику, моушн-дизайнер в редакторе Rive
задаёт стиль, физику и характер компонентов без кода.

Слоган: «Модель пишет структуру. Дизайнер задаёт движение. Один поток — любая эстетика, на вебе и нативно.»

Боли, которые закрываем: «мёртвые карточки» (AI-интерфейсы дёргаются и моргают при стриминге) и разрыв кода и
дизайна (анимации и стили каждого компонента программируют руками). Разработчик подключает рендерер и кит;
дизайнер открывает базовый кит в Rive, меняет стиль, типографику, пружины, hover/press и состояния загрузки,
экспортирует `.riv` — все экраны модели оживают в новом стиле без коммита в код.

Главный вау-момент (тай-брейкер): горячая замена всего дизайн-языка и физики прямо посреди живого стрима
перетаскиванием одного `.riv`. Стрим не прерывается, `$state`, вкладки, слайдеры, текст и каретка инпута
сохраняются.

### 1.2 Хакатон: трек, судейство, подача

- Burn The Chat (OpenUI Buildathon), онлайн, команда. Трек **Renderer («Firestarter»)**, приз — Mac Studio
  M5 Max ($3,799). Один build — максимум один трековый приз; Hottest Build (голоса, PS5-бандл) и Best Use of
  Monid ($1,500) суммируются с трековым. Первые 150 мейкеров с принятым build — $100 кредитов OpenUI Cloud.
- Засчитывается, если: читает OpenUI Lang и рисует настоящий нативный UI своего стека; рендерит по мере стриминга;
  другой человек может установить и запустить пример. Не засчитывается: второй рендерер для занятого стека,
  смена модели, ещё одно React-приложение. Всё на openui.com/integrations — занято. ⚠ R-17
- Почему стек свободен (IDEA §2, на 2026-12-16): Rive нет в integrations, среди 70 поданных рендереров, среди
  276 свежих `openui`-репозиториев GitHub и в словаре генератора идей организаторов. Перед подачей люди
  перепроверяют лидерборд и integrations.
- Судьи: три критерия по 1–5, веса равные. **Spec coverage** (какая часть OpenUI Lang работает, начинать с
  частых компонентов: cards, text, lists, buttons), **Streaming quality** (рендер вживую по мере ответа),
  **The code** (нативно для платформы, легко взять и использовать). Судьи могут перенести проект в другой трек.
- Ориентиры сильных подач: проход официального conformance 1.0 («72/72», «71/71», «59/59», «12 interaction
  cases»), «all 82 standard components» (у кого-то 86–108), нативно без WebView, установка одной командой.
- Подача (делают люди, вне Longhaul ⚠ R-4): build на burnthechat.com — название, строка о проекте, трек, ссылка
  на repo/пакет, видео ~1 мин (YouTube/Loom), шаги установки и рабочий пример, флажок Leaderboard (оставить),
  флажок Best Use of Monid (если претендуем). Публичный пост в X (`@openuidev`) или LinkedIn (`OpenUI`) со ссылкой
  на build; пост проверяют. Смена ссылки на repo/пакет требует нового поста. Подаёт team lead под своим именем,
  тиммейт указан в описании и отмечен в посте; приз получает team lead ⚠ R-1. Править можно до закрытия приёма.
- Правила кода: AI-инструменты и open-source разрешены; любые модели; OpenUI должен делать реальную работу.

### 1.3 Сроки (UTC)

| Событие | UTC | PT |
| --- | --- | --- |
| Старт хакатона | 2026-12-08 17:00Z | Dec 8 09:00 |
| Проект создан, M0 | 2026-12-16 (допущение: init вечером) | — |
| Контракт и `KIT.md` v0 заморожены | первые 3 ч M0, не позже 2026-12-17 08:00Z | Dec 17 00:00 |
| Go/no-go пробы Rive (S1–S7) | 2026-12-17 22:00Z | Dec 17 14:00 |
| Feature freeze, go/no-go нативки | 2026-12-20 04:00Z | Dec 19 20:00 |
| Внутренний дедлайн: подача и пост | 2026-12-21 04:00Z | Dec 20 20:00 |
| Конец приёма работ и правок | **2026-12-21 07:59Z** | Dec 20 23:59 |
| Конец голосования | 2026-12-22 07:59Z | Dec 21 23:59 |
| Объявление победителей (только победители) | 2026-12-22 | — |

Вехи с датами — `PHASE0.md` §6. После freeze — только багфиксы и полировка `.riv` (R-10).

### 1.4 Измеримые критерии

| # | Критерий | Порог |
| --- | --- | --- |
| K1 | Conformance Level 1 (program) | все кейсы `spec/fixtures/1.0` проходят, отчёт N/N |
| K2 | Conformance Level 2 (interactions) | все `interactions.json` проходят через наш путь событий |
| K3 | Покрытие `openuiLibrary` | P0: 17 базовых; P1: все из `spec.json` (~82); неизвестный компонент не роняет рендер |
| K4 | Стриминг | первый призрачный слот < 100 мс после первого чанка; узлы не перемонтируются между чанками |
| K5 | Производительность | 60 fps при 300 узлах сцены, Chrome, ноутбук уровня M1 |
| K6 | Hot-swap `.riv` | < 150 мс на 300 узлах; сохраняются `$state`, текст и каретка инпута, слайдеры, вкладки, фокус |
| K7 | Фокус во время стрима | ввод в Input и drag слайдера посреди стрима не теряют фокус и значение (автотест + ручная) |
| K8 | Запуск у судьи | `npm i && npm run dev` < 2 мин; публичная песочница работает без API-ключа (реплеи) |

### 1.5 Приоритеты и что не делаем

**P0 — без этого не подаём:** веб-песочница (реплеи записанных стримов, регулятор скорости, колонка исходника);
парсинг, стриминг, `$state`, выражения, действия через `@openuidev/lang-core`; 17 базовых компонентов (§5.2, T1);
базовый кит Editorial + ещё одна тема, hot-swap и drag-and-drop своего `.riv`; conformance L1, README, деплой,
видео, пост.

**P1 — после P0:** все компоненты `openuiLibrary`; темы 3 и 4; conformance L2 и автотест фокуса; live-режим с
моделью (BYOK) и инкрементальные патчи; галерея компонентов, страница отчёта conformance; слой доступности
(DOM-зеркало).

**P2 — по остатку, таймбокс:** нативное окно C++ (таймбокс 1 день) ⚠ R-3; Monid-сценарий через `Query` ⚠ R-15.

**P3 — максимум качества, когда остальное готово:** цельные артборды компонентов OpenUI вместо сборки из
примитивов (§6.5): своя хореография, эффекты на весь компонент, плавные линии графиков; сначала компоненты из
видео, затем по частоте; полноэкранные `Backdrop`/`Overlay` для характера тем.

**Не делаем:** мобильную вёрстку, RTL, inline-форматирование внутри абзаца, отрисовку выделения текста,
виртуализацию длинных списков, SSR, React где-либо в рантайме.

**Делают люди, агентам не планировать** ⚠ R-2, R-4, R-16: `.riv`-киты и темы в редакторе Rive (включая пробный
`.riv` для M0), тариф Rive, видео, пост, форма подачи, публикация npm с токеном, публичность репо, ручные
проверки (K5, ручная часть K7, K8 на чистой машине, качество моушна).

IDEA DoD шире ТЗ (4 темы, нативка, L2 обязательны) — побеждают приоритеты ТЗ ⚠ R-14.

### 1.6 Термины

- **Примитив** — один из ~21 артбордов кита (`Primitive` в §4.1); компоненты OpenUI собираются из них в коде.
- **Кит** — `.riv`-файл = одна тема; **базовый кит** — Editorial, всегда загружен как запасной.
- **Сцена** — плоский список `SceneNode` с прямоугольниками; общий контракт Core и хоста.
- **Призрак (Ghost)** — узел-заглушка на месте неразрешённой ссылки во время стрима ⚠ R-6.
- **Ключ** — `${statementId}/${путь внутри компонента}`, стабилен между чанками.
- **Hot-swap** — замена активного кита без потери состояния.
- **Цельный артборд** (P3) — артборд с именем компонента OpenUI, рисует компонент целиком.

## 2. OpenUI: что нужно знать

### 2.1 Язык и библиотека

- Построчно `identifier = Expression`; вход — `root`, без него — первый вызов root-компонента библиотеки
  (предупреждение `no-root`). Аргументы позиционные, по порядку ключей Zod; `null` пропускает опциональный.
  Ссылки вперёд разрешены (hoisting), при повторе имени побеждает последнее.
- Выражения: вызов компонента, строка, число, bool, null, массив, объект, ссылка, тернарник, операторы.
  Реактивные `$variables`, биндинги к инпутам, `Query`/`Mutation` к инструментам хоста. Функции `@Name(args)`
  (встроенные и кастомные, чистые, синхронные). Действия: `@ToAssistant(message, context?)`, `@OpenUrl`, `@Set`,
  `@Reset`, `@Run`, кастомные `@Name`; несколько — `Action([...])`.
- Коды ошибок: `unknown-component`, `missing-required`, `null-required`, `type-mismatch`, `excess-args`,
  `inline-reserved`, `unknown-function`, `no-root`, `parse-failed`, `runtime-error`. Ошибка удаляет минимальную
  единицу, остальное рендерится; сгенерированное не роняет хост (language.md §8, §10).
- Формат хранения сообщений: маркеры `]]>openui:content`, `]]>openui:context`, `]]>openui:end` (prompt.md §7).
- Стандартная библиотека: `openuiLibrary` из `@openuidev/react-ui/genui-lib` — root `Stack`, полный набор
  (`Stack`, `Tabs`, `Carousel`, `Accordion`, `Modal` и др., ~82 компонента ⚠ R-14). Не путать с
  `openuiChatLibrary` (root `Card`).
- `spec/openui-library.json` генерируется один раз и коммитится:
  `npx @openuidev/cli generate <lib.ts> --spec --out spec/openui-library.json`, где `lib.ts` реэкспортирует
  `openuiLibrary`. CLI грузит entry в Node; если не грузится — `library.toSpec()` из скрипта. React и
  `@openuidev/react-ui` — только во временной папке скрипта генерации, не в `package.json` ⚠ R-13.

### 2.2 `@openuidev/lang-core`

Подтверждено доками (`research/openui/openui-docs-full.txt`, искать grep):
- `createStreamingParser(schema, rootName?)` → `StreamParser { push(chunk, complete?), set(fullText, complete?),
  getResult(complete?) }`; `schema` — `LibraryJSONSchema`. `parse`/`push` не бросают исключений.
- `ParseResult { root: ElementNode | null, rootExpression?, meta: { incomplete, unresolved, orphaned,
  statementCount, errors }, queryStatements, ... }`; `ElementNode { type: "element", typeName, props, partial }`.
- `mergeStatements`, `generatePrompt`, `generateSystemPrompt({ library, promptOptions })` экспортируются из
  `lang-core`.
- `vue-lang`, `svelte-lang`, `angular-lang` построены на **renderer runtime `lang-core` 1.3**: выражения,
  `$state`, action plans, queries, mutations, custom actions, функции работают как в `react-lang`. `toolProvider` —
  map async-функций или MCP-подобный клиент. Компонент получает `statementId` (angular-lang).

Не подтверждено: публичный framework-free API renderer runtime (store, evaluate, dispatch) и позиции
неразрешённых ссылок в дереве. ТЗ: первая задача — прочитать исходник `svelte-lang` (самая тонкая обёртка) и
повторить адаптер без фреймворка. Проба M0 — AC-0.2 ⚠ R-12.

### 2.3 Стриминг: правила спеки, влияющие на рендер

language.md §4: валидный рендер после каждого чанка; завершённые statements не меняются; pending tail
закрывается неявно; Query/Mutation не запускаются во время стрима; хост сам объявляет конец стрима; ошибки
показываются только после конца; итог стрима равен batch-разбору. §2.3: неразрешённая ссылка в позиции
компонента ничего не рендерит, в массиве — выпадает. §4 п.5: «no placeholders» — неразрешённый элемент массива
не показывается дыркой или скелетоном. §10: клиент MAY управлять темпом визуального появления.
Призрачные слоты ТЗ (§5.5) противоречат §4 п.5 ⚠ R-6: по умолчанию призраки — только визуальный слой сцены,
дерево разбора и conformance их не видят, в песочнице есть режим `strict` без призраков.

Инкрементальное редактирование (language.md §7, prompt.md §6.4): модели уходят текущая программа и запрос,
приходит патч (только изменённые statements); слияние по имени, `name = null` удаляет statement, недостижимые
от `root` удаляются, state-декларации остаются. Спека: мержить после окончания стрима патча.

### 2.4 Conformance

- Фикстуры `thesysdev/openui` → `spec/fixtures/1.0/` (области grammar, entry, evaluation, state, actions, errors,
  editing, streaming; 76 JSON-файлов) и тестовая библиотека `library.json`: root `Stack`, 12 компонентов,
  функция `@Upper(text)` и действие `@CopyToClipboard(text)` — их реализует раннер.
- **L1 (program):** `input.oui` или `chunks.json` (+ конец стрима), `patch.oui`, `validation.json` →
  каноническая JSON: `root`, `errors` (`{code, statementId}`), `unresolved`, `orphans`, `incomplete`, `state`,
  `statements`. Сравнение: `errors` — мультимножество, `unresolved`/`orphans` — множества, остальное точно;
  стриминг сверяется и после последнего чанка, и с batch-разбором склейки; `*-roundtrip-*` — сериализация и
  повторный разбор. `message`/`hint` не сравниваются.
- **L2 (interaction):** `interactions.json` — `{click: id}`, `{type: [id, text]}`, `{tool, result}`, где `id` —
  statementId Button/Input; сверяются `events` (по перечисленным ключам), `state`, `toolCalls`. Нужны тестовые
  рендереры `Form`, `Input`, `Button`.
- Эталонные раннеры: `packages/lang-core/src/__tests__/conformance.test.ts`; для interactions источники
  называют разные пути (`react-lang/.../conformance.interactions.test.tsx` и
  `lang-core/src/runtime/renderer/__tests__/...`) — найти фактический в M0 (AC-0.2).
- Детали — `sources/research/openui/conformance-fixtures-README.md`, language.md Appendix B.

## 3. Архитектура

### 3.1 Поток данных

```
 поток текста ──► Core (TS, без DOM)                                      Host
 (LLM / реплей)    lang-core: streaming parser + renderer runtime          │
                   ($state, выражения, действия, Query/Mutation)          │
                   ▼                                                      │
                дерево OpenUI-элементов (type, props, statementId)        │
                   │ composition: ~82 компонента → ~20 примитивов (VNode) │
                   ▼                                                      │
                layout (Yoga) ◄── Kit.tokens + Kit.measure() ─────────────┤
                   ▼                                                      │
                Scene: плоский список {key, primitive, rect, props} ────► │ Web: @rive-app/webgl2-advanced
                   ▲                                                      │  пул артбордов, пружина rect,
                   └────────── HostEvent {click|input|change|focus} ◄─────│  pointer → SM, DOM-зеркало
                                                                          │ Native: C++ rive-runtime + GLFW (P2)
```

### 3.2 Ключевые решения

1. **Парсер и рантайм не пишем.** `@openuidev/lang-core` 1.3: streaming parser, renderer runtime,
   `mergeStatements`, `generateSystemPrompt` — поведение 1:1 с эталоном, почти бесплатный L1. Свой код — слой
   «элемент → примитивы → сцена».
2. **Кит из ~20 примитивов, а не из 82 компонентов.** 82 × 4 темы за 4 дня нарисовать нельзя. Компоненты
   собираются в коде из `Surface`, `Text`, `Button`, `Bar`…; дизайнер стилизует 20 артбордов — меняется вся
   библиотека. Цена — меньше контроля над хореографией целого компонента; P3 добавляет цельные артборды,
   примитивы остаются запасным путём.
3. **Раскладку делает хост, анимацию — Rive.** Yoga считает прямоугольники; каждый узел рисуется своим
   инстансом артборда в своём rect (`Fit.layout`). Перемещения между кадрами раскладки — пружина с параметрами
   кита (физика меняется с темой). Всё внутри rect (hover, press, рост бара, набег цифр, пульс слота) — state
   machine и data binding Rive.
4. **Состояние живёт в Core, а не в Rive.** Hot-swap = загрузить новый `.riv`, пересоздать инстансы по тем же
   ключам, заново применить props сцены. `.riv` хранит только внешний вид.
5. **Текстовый ввод — скрытый DOM `<input>`** (IME, вставка, мобильная клавиатура, доступность). Rive рисует
   текст и каретку из VM-свойств `text`, `caret`, `focused`. Встроенный Text Input Rive не используем.
6. **Плоская сцена — общий контракт.** С первого часа работа параллельна: Core проверяется отладочным
   Canvas2D-рендерером, хост кормится JSON-сценами (PHASE0 §4).

### 3.3 Стек

| Слой | Выбор | Зачем |
| --- | --- | --- |
| Язык, сборка | TypeScript 5, Vite, npm; Node 24 (CI профиля) | минимум трения для судьи |
| Парсер, рантайм, промпт | `@openuidev/lang-core` 1.3 | эталонное поведение |
| Спека библиотеки | `spec/openui-library.json` из `openuiLibrary` (§2.1) | имена и пропсы без React в рантайме |
| Рендер в вебе | `@rive-app/webgl2-advanced` (низкоуровневый API, Rive Renderer) | много инстансов на одном canvas, свой цикл кадра (проба S1) |
| Раскладка | `yoga-layout` | flexbox без своего движка |
| Markdown | `marked` (только lexer), если Markdown есть в пропсах `spec.json` | блоки → `Text` |
| Тесты | `vitest`; Playwright (`e2e/`, профиль) | conformance, фокус, e2e |
| Модель (live) | любая; по умолчанию `claude-sonnet-5-5` (по ТЗ), BYOK ⚠ R-19 | ключ только в памяти вкладки |
| Деплой | статика, GitHub Pages или Vercel ⚠ R-4 | реплеям сервер не нужен |
| Нативка (P2) | C++17, `rive-runtime`, GLFW, Core — дочерний процесс Node ⚠ R-3 | тот же Core, без WebView |

Каждая зависимость — в `deps.allow` через ADR (профиль ts).

### 3.4 Раскладка репо

ТЗ §5 задаёт `src/contract.ts`, `src/core/`, `src/web/`, `conformance/`; профиль ts — `src/contracts/`,
`src/modules/<m>/`, тесты в `src/**` и `tests/**`, правила dependency-cruiser. По умолчанию — механика профиля с
модулями ТЗ ⚠ R-7; перестройка — задача M0 (PHASE0 N1).

| ТЗ §5 | В проекте | Модуль, машина |
| --- | --- | --- |
| `package.json` (общий), `README.md`, Vite-конфиг, `src/index.ts` (точка входа пакета) | корень | root, naezo |
| `src/contract.ts` | `src/contracts/index.ts` + `src/contracts/fixtures/` | contract, naezo |
| `src/core/{runtime,components,layout,scene}` | `src/modules/core/…`, `tests/core/` | core, naezo |
| `spec/openui-library.json` | `spec/`, `scripts/gen-spec.sh` | core, naezo |
| `src/debug/canvas2d.ts` | `src/modules/debug/` | debug, naezo |
| `conformance/` (runner, focus, fixtures-submodule) | `tests/conformance/`, фикстуры вендорятся ⚠ R-8 | conformance, naezo |
| `src/web/{host,input,kit,spring}` | `src/modules/web/…`, `tests/web/` | web, unwinned |
| (новое) LLM-клиент, промпт, режим патчей в UI | `src/modules/llm/`, `tests/llm/` | llm, unwinned |
| `scripts/record.ts` | `scripts/record.ts` | llm, unwinned |
| `playground/`, `playground/streams/*.jsonl` | `playground/` | playground, unwinned |
| `kits/` (`*.rev`, `*.riv`, `KIT.md`) | `kits/`, `scripts/kit-lint.ts` | kits, unwinned |
| `native/` | `native/` (вне `verify`) | native, unwinned |

Модуль импортирует другой только через `src/contracts`; `src/index.ts`, `playground/`, `native/` и тесты
склеивают модули. Деление — `PHASE0.md` §1–§2 ⚠ R-9.

## 4. Контракты

### 4.1 `src/contracts` (ТЗ `src/contract.ts`)

Замораживается в первые часы M0. Владелец — naezo, правка — ADR и approve лида unwinned (PHASE0 §3).

```ts
export type Primitive =
  | 'Surface' | 'Text' | 'Number' | 'Button' | 'Input' | 'Toggle' | 'Slider'
  | 'Select' | 'MenuItem' | 'Tab' | 'Tag' | 'Divider' | 'Progress'
  | 'Bar' | 'Arc' | 'Segment' | 'Dot' | 'Ghost' | 'Image' | 'Scrim' | 'Fallback';

export interface Rect { x: number; y: number; w: number; h: number }

export interface SceneNode {
  key: string;                 // стабильный: `${statementId}/${путь внутри компонента}`
  primitive: Primitive;        // = имя артборда в ките
  rect: Rect;                  // CSS px, координаты сцены
  z: number;
  clip?: Rect;                 // модалки, скролл-контейнеры
  rotate?: number;             // радианы, для Segment
  props: Record<string, string | number | boolean>; // = свойства view model артборда
  role?: 'button' | 'input' | 'toggle' | 'slider' | 'select' | 'tab'; // интерактивность
  label?: string;              // для DOM-зеркала и скринридера
}

export interface Scene { width: number; height: number; nodes: SceneNode[] }

export type HostEvent =
  | { type: 'click'; key: string }
  | { type: 'input'; key: string; value: string; caret: number }
  | { type: 'change'; key: string; value: number | boolean | string }
  | { type: 'focus' | 'blur'; key: string };

export interface KitTokens {   // глобальная view model `Tokens` в .riv
  space: number; radius: number; textScale: number;
  springStiffness: number; springDamping: number; enterStagger: number;
}

export interface Kit {
  tokens: KitTokens;
  measure(style: string, text: string, maxWidth: number): { w: number; h: number };
}

export interface Core {
  push(chunk: string): void;
  end(): void;
  reset(program?: string): void;
  applyPatch(chunk: string, done: boolean): void; // инкрементальное редактирование
  setKit(kit: Kit): void;
  layout(width: number): Scene;
  dispatch(e: HostEvent): void;
  onChange(cb: () => void): () => void;
  onHostAction(cb: (a: { action: string; args: unknown[] }) => void): () => void; // ToAssistant, OpenUrl, кастомные
  focusedKey(): string | null;
}
```

Дополнения v0 (допущение, ADR naezo в M0): фабрика `createCore(opts)` с выбором библиотеки (`openuiLibrary` или
`library.json` фикстур) и флагом `ghosts`; отладочный снимок для раннера L1, если канонический JSON не собрать из
`lang-core` напрямую; JSON-сцены `src/contracts/fixtures/scenes/*.json` (`satisfies Scene`).

### 4.2 Контракт кита (`kits/KIT.md`, владелец unwinned)

- Один `.riv` = одна тема. Артборд на каждый примитив, имя = `Primitive`.
- У каждого артборда view model `<Primitive>VM`, свойства названы как ключи `SceneNode.props`. Триггеры у всех:
  `enter`, `exit`. У интерактивных — булевы `hover`, `pressed`, `focused`, `disabled`.
- State machine каждого артборда — `SM`. Глобальная view model `Tokens` с полями `KitTokens`.
- Артборды на Rive Layouts и тянутся под любой rect (`Fit.layout`).
- Чего нет в пользовательском ките, берётся из базового Editorial: можно перерисовать хоть один `Button`.
- P3: необязательные артборды с именами компонентов OpenUI (`BarChart`, `CardHeader`, …) и полноэкранные
  `Backdrop`/`Overlay` (§6.5). Размер цельного артборда для Yoga объявляется в `KIT.md`.
- `KIT.md` дополняется только PR с approve лида naezo. Соответствие `.riv` контракту проверяет `kit-lint`
  (допущение: имена артбордов, VM и SM читаются рантаймом — проба AC-0.5).

### 4.3 Свойства примитивов v0

| Примитив | props |
| --- | --- |
| Surface | `variant` enum: card, panel, inset, modal, header; `tone` enum |
| Text | `text`, `style` enum: h1, h2, h3, body, caption, label, code; `tone` |
| Number | `value` (число, кит сам интерполирует набег), `prefix`, `suffix`, `decimals` |
| Button | `label`, `variant` enum: primary, secondary, tertiary, danger |
| Input | `text`, `placeholder`, `caret`, `invalid`, `multiline` |
| Toggle | `checked`, `kind` enum: checkbox, radio, switch, `label` |
| Slider | `value` 0..1, `label` |
| Select / MenuItem | `label`, `open` / `label`, `selected` |
| Tab | `label`, `active` |
| Tag | `label`, `tone` |
| Progress | `value` 0..1 |
| Bar | `value` 0..1 (кит анимирует рост), `tone`, `horizontal` |
| Arc | `start`, `end` 0..1 (trim path), `tone`, `thickness` |
| Segment / Dot | `tone` (длина — ширина rect, угол — `rotate`) |
| Ghost | `kind` enum: block, line, chart (пульс, «дыхание») |
| Image | `src` (VM image) |
| Fallback | `text` (имя неизвестного компонента) |

`Divider` и `Scrim` в таблице ТЗ без props (допущение: только `tone`).

## 5. Core (naezo)

### 5.1 Runtime (`src/modules/core/runtime`)

1. `spec/openui-library.json` — §2.1.
2. Парсер: `createStreamingParser(spec.schema, spec.root)`, `push(chunk)` на каждый чанк; `Core.end()` —
   `push`/`getResult` с `complete = true` (допущение). Ошибки — из `meta.errors`.
3. Состояние, выражения, действия, `Query`/`Mutation`, функции — renderer runtime `lang-core` 1.3: адаптер без
   фреймворка по образцу `svelte-lang` (подписка на store, `dispatch` при событиях, `toolProvider` для запросов)
   ⚠ R-12.
4. Ошибки показываем только после `end()`; в отладочной панели песочницы — список `errors` с кодами.
5. Действия хоста (`@ToAssistant`, `@OpenUrl`, кастомные) → `onHostAction`. Песочница на `@ToAssistant`
   отправляет новый ход модели.

### 5.2 Композиция компонентов (`src/modules/core/components`)

Компонент — функция `(props, ctx) => VNode`, `VNode` — примитив + Yoga-стиль + дети. Ключ = `statementId` + путь
внутри компонента. Точные имена и пропсы — из `spec.json`; кроме T1 имена ориентировочные.

| Ярус | Веха | Компоненты | Из чего |
| --- | --- | --- | --- |
| T1 | M1 | Stack, Card, CardHeader, TextContent, Button, Buttons, Form, FormControl, Input, Select, SelectItem, Tabs, TabItem, Table, Col, BarChart, Series + 12 компонентов `library.json` фикстур | Surface, Text, Button, Input, Select, MenuItem, Tab, Bar, Ghost |
| T2 | M2 | остальные поля форм (textarea, чекбоксы, радио, переключатели, слайдер), LineChart, PieChart и другие графики, Callout, Tag, разделитель, прогресс | Toggle, Slider, Segment, Dot, Arc, Tag, Divider, Progress, Number |
| T3 | M3 | Modal, Accordion, Carousel, Steps, картинки, выбор даты и прочие редкие | композиции T1/T2, Scrim, Image |
| — | всегда | неизвестный компонент | `Fallback` с именем, без падения |

Markdown внутри текста: `marked.lexer` → блоки (заголовок, абзац, список, код) → `Text` со стилем. Inline-
форматирование не поддерживаем. Неподдержанное — список в README.

### 5.3 Графики

Rive не строит пути по данным, графики собираются из примитивов:
- столбчатые: `Bar` на значение, высота через rect, рост анимирует кит;
- линейные: `Segment` между соседними точками (длина = `rect.w`, угол = `rotate`) + `Dot`;
- круговые и кольцевые: `Arc` на сектор, `start`/`end` привязаны к trim path;
- оси и подписи: `Text` и `Divider`.

### 5.4 Раскладка (`src/modules/core/layout`)

- `yoga-layout`: VNode → дерево Yoga → абсолютные `Rect`.
- Отступы, радиусы, масштаб текста — из `Kit.tokens`: при смене темы меняется геометрия, а не только цвет.
- Высота текста — `Kit.measure()` (реализует web). До кита — заглушка на `canvas.measureText` (в Node — оценка по
  длине строки, допущение).
- Пересчёт на каждый чанк, цель < 4 мс на 300 узлов; не уложились — кеш measure по `(style, text, width)`.

### 5.5 Сцена и стриминг (`src/modules/core/scene`)

- Неразрешённая ссылка → узел `Ghost` с ключом этого имени и размером по типу слота (блок, строка, график)
  ⚠ R-6. Откуда брать позицию слота — проба AC-0.2; если `lang-core` её не отдаёт, призрак — у pending-statement.
- Ссылка разрешилась → реальный узел с тем же префиксом ключа; хост играет `exit` у призрака и `enter` у нового.
- Узел с сохранившимся ключом не пересоздаётся, меняются только props: значения и графики морфятся без
  моргания, фокус не теряется.
- Порядок появления — `enterStagger` из токенов, по обходу дерева.
- `ghosts: false` (режим `strict`) — сцена без призраков; так гоняются L1/L2.

### 5.6 Инкрементальные патчи (`Core.applyPatch`)

- Режим редактирования (prompt.md §6.4): модели — текущая программа и запрос, обратно — изменённые statements.
- Во время стрима патча сливаем только **завершённые** строки (с `\n`) через `mergeStatements`; незавершённую не
  трогаем, чтобы не выкинуть недописанный `root`. После конца — финальный merge. Изменения видны во время стрима.
  Финальный результат обязан совпасть с мержем по language.md §7 (кейсы `editing/`).
- Колонка исходника подсвечивает пришедшие строки патча.

## 6. Web host и Rive (unwinned)

Имена API Rive — из ТЗ, не подтверждены локально; проверяются пробами §10 ⚠ R-11.

### 6.1 Host (`src/modules/web/host`)

- Один `<canvas>` на вьюпорт, `@rive-app/webgl2-advanced`, учёт `devicePixelRatio`, свой цикл
  `requestAnimationFrame`.
- Пул `Map<key, {artboard, sm, vmi, rect, spring}>`. Diff сцен:
  - новый ключ: `file.artboardByName(primitive)` → state machine `SM` → VM instance → props → триггер `enter`;
  - исчезнувший ключ: триггер `exit`, удаление через `exitMs` (по умолчанию 300 мс);
  - существующий ключ: только изменившиеся props, цель пружины = новый rect.
- Отрисовка: сортировка по `z`; для узла `artboard.width/height = rect` (`Fit.layout`), `renderer.save →
  translate/rotate → clip → artboard.draw → restore`.
- Rect округляется до физического пикселя (при дробном DPR иначе щели между примитивами).
- Скролл: колесо и тач меняют `scrollY`, рисуются только видимые узлы.
- Пружина rect (`spring.ts`): `springStiffness`, `springDamping` из токенов.

### 6.2 Ввод и доступность (`src/modules/web/input`)

- Pointer: hit-test по rect с учётом `z` и `clip` → `sm.pointerDown/Move/Up` в локальных координатах артборда
  (hover/press рисует Rive) → `HostEvent` в Core. Если pointer в SM не работает (S5) — hover/press через VM-булевы.
- Slider и перетаскиваемое: drag считает хост, значение → Core (`change`) → VM `value`.
- DOM-зеркало: невидимый слой поверх canvas (`opacity: 0`, `pointer-events: none`) с `<button>`, `<input>`,
  `role`, `aria-label` для каждого интерактивного узла — Tab-навигация, скринридер, фокус (P1).
- Текстовый ввод: у фокусированного Input скрытый `<input>` по его rect; `input` → `HostEvent.input` → Core → VM
  `text`, `caret`. DOM-элемент привязан к ключу и не пересоздаётся при перерисовке и hot-swap (K7).
- Enter в поле формы и Space/Enter на кнопке — через DOM-зеркало.

### 6.3 Кит и hot-swap (`src/modules/web/kit`)

- Базовый Editorial грузится всегда (запасной), активный кит — поверх.
- `tokens` — из глобальной VM `Tokens`.
- `measure()`: невидимый инстанс артборда `Text` с заданной шириной, высота после `advance`. Если не читается
  (S4) — `canvas.measureText` со шрифтом темы (`.ttf` рядом с `.riv`).
- Hot-swap: drop файла или переключатель → загрузка `RiveFile` → `core.setKit()` → новый layout → пересоздание
  инстансов всех ключей из нового файла (props из сцены) → `enter` со stagger. Скрытый `<input>` и Core не
  трогаются. Цель < 150 мс на 300 узлах; не укладываемся — прогрев файлов тем заранее (S6).
- Drag-and-drop на всё окно, только `.riv`; ошибка загрузки — тост, текущая тема остаётся.

### 6.4 Темы (`kits/`, делают люди ⚠ R-2)

| Тема | Что меняется кроме цвета |
| --- | --- |
| Editorial Precision (база, все ~20 примитивов) | мягкая пружина, деликатный пульс призраков, плавный набег цифр, рост столбцов |
| Retro Arcade / CRT | пиксельный шрифт, ступенчатые `enter`, жёсткая пружина, тактильные нажатия, scanline-оверлей в `Surface` |
| Studio Blueprint | прорисовка контуров `Surface`/`Bar` по trim path по мере прихода токенов, сетка, моно-шрифт |
| Tactical Sci-Fi HUD | угловатые `Surface`, «захват цели» на `enter` при разрешении ссылок, резкие `Segment` |

Темы 2–4 перерисовывают 8–10 заметных примитивов (Surface, Text, Number, Button, Input, Ghost, Bar, Arc, Tab,
Tag) и токены, остальное — из базы. Во всех темах одна и та же программа. Лучше 2 выверенные темы, чем 4 сырые;
тема 4 режется первой. `kits/` содержит исходники `.rev` и экспорт `.riv`.

### 6.5 Цельные артборды компонентов (P3)

Сборка из примитивов теряет: хореографию целого компонента (каскад содержимого карточки, переезд подчёркивания
вкладок), эффекты на весь компонент (свечение, прорисовка контура, «захват цели»), плавные линии и заливки
графиков, индивидуальный вид компонентов.

- Есть в ките артборд с именем компонента OpenUI → хост рисует компонент им целиком. Детей (children у `Card`)
  по-прежнему раскладывает Yoga, цельный артборд рисует свою часть: фон, заголовок, данные.
- Данные — через VM компонента: скаляры как свойства, массивы (столбцы, точки, строки) — списки VM instances.
- Размер для Yoga: фиксированная высота, минимальная или «растягивается по детям» — в `KIT.md`.
- Порядок выбора: цельный артборд активной темы → примитивы активной темы → примитивы базовой темы. Цельный
  артборд базовой темы в чужую тему не подставляется.
- Линии и заливки: артборд с фиксированным числом точек (например 12), Y вершин пути привязан к числам VM (S8);
  не работает — ломаная из `Segment` со скруглёнными стыками.
- `Backdrop` и `Overlay`: артборды на весь вьюпорт под и над сценой (развёртка CRT, сетка чертежа, рамка HUD).
- Очередь: (1) компоненты из видео — `Card`/`CardHeader`, метрика с набегом цифр, `BarChart`, `LineChart`,
  `Tabs`, скелетон целого блока; (2) `Backdrop`/`Overlay` тем 2–4; (3) остальные графики, `Table`, поля форм;
  (4) остальное по частоте в записанных стримах. Сначала базовая тема, потом остальные. P3 можно остановить в
  любой момент без поломок. Код: выбор артборда и VM-списки — web (unwinned); маппинг props → VM и размеры для
  Yoga — core (naezo). Начинать с выбора артборда, без него артборды не подключатся.

## 7. Песочница, LLM, реплеи (unwinned)

### 7.1 LLM и промпт (`src/modules/llm`)

- Системный промпт: `generateSystemPrompt({ library: spec, promptOptions })` на сборке, лежит статикой.
- Live (P1): пользователь вводит свой ключ; ключ только в памяти вкладки (не storage, не URL); запрос напрямую к
  провайдеру со стримингом, наш сервер ключ не видит. CORS из браузера — проба AC-0.7.
- Режим патчей: модели — текущая программа и запрос (§5.6).

### 7.2 Реплеи

- `scripts/record.ts` пишет `{t, chunk}` построчно в `playground/streams/*.jsonl`. Ключ — `.env` машины
  unwinned, не коммитится ⚠ R-19.
- 8 сценариев: Q4-выручка с калькулятором (главное демо: «Разбор выручки за Q4 с прогнозом и калькулятором
  сценариев»), её патч «по неделям», регистрация, дашборд поддержки, трип-план, настройки, таблица, график-heavy.
- Реплей проигрывается с исходными интервалами `t`, умноженными на скорость.

### 7.3 UI песочницы (`playground/`)

- Обычный HTML вокруг canvas, без React: поле запроса, выбор реплея, скорость ×0.5–×4, колонка исходника со
  стримящимися строками, переключатель тем, зона drop, панель ошибок, переключатель `strict` (R-6), отладочный
  оверлей (fps, число узлов, время hot-swap, время первого призрака).
- Галерея: страница с программой, где использованы все компоненты из `spec.json`.
- Отчёт conformance: страница с результатами раннера (JSON из `tests/conformance/`, собирается в CI или вручную).
- Работает без ключа по публичной ссылке (K8).

## 8. Conformance и тесты (naezo)

### 8.1 L1 (`tests/conformance/runner.test.ts`)

`library.json` фикстур → парсер (или чанки `chunks.json` + конец) → каноническая JSON → сравнение по §2.4.
`@Upper` и `@CopyToClipboard` реализуются в раннере. Фикстуры — копия `spec/fixtures/1.0` на зафиксированном
коммите `thesysdev/openui` в `tests/conformance/fixtures/1.0/` ⚠ R-8. Отчёт — JSON `N/N` по областям.

### 8.2 L2 и фокус

- L2: тот же `Core` с заглушкой кита; `click`/`type`/`tool` идут через `core.dispatch()` — настоящий путь
  событий; сверяем `events`, `state`, `toolCalls`.
- `focus.test.ts`: стрим, на середине `type` в Input → дальше чанки → ключ Input не менялся, значение и
  `focusedKey()` на месте. Браузерная часть K7 — e2e и ручная проверка.

### 8.3 Уровни тестов

unit/integration — vitest (`src/**`, `tests/**`); e2e — Playwright `e2e/ac-*.spec.ts` против `npm run dev`/
`preview`, Chromium headless с WebGL2 (допущение: SwiftShader; проба AC-0.4); пороги времени в CI мягче ⚠ R-18; ручные — люди
(ACCEPTANCE) ⚠ R-16.
Сценарии — `ACCEPTANCE.md`.

## 9. Нативное окно (P2, unwinned, таймбокс 1 день) ⚠ R-3

- C++17 + `rive-runtime` + GLFW + GL-бэкенд Rive Renderer.
- Core — дочерний процесс: `node dist/core-cli.js --stream playground/streams/q4.jsonl --kit kits/editorial.riv`. Сцены — по
  stdout как NDJSON, ввод (мышь, GLFW char callback) — по stdin как `HostEvent`.
- C++ повторяет логику host: пул по ключам, props в VM, отрисовка в rect, hot-swap по клавише.
- Сборка вне `scripts/verify` (своя команда в `native/README.md`); `rive-runtime` скачивается скриптом, не
  submodule (R-8).
- Go/no-go 2026-12-20 04:00Z. Не взлетело — вырезаем из видео и README, веб остаётся полноценным.

## 10. Пробы M0

Спайк ТЗ (S1–S8) + пробы внешних API. Итоги — ADR и заметки в `docs/architecture/contracts/`. Сценарии —
`ACCEPTANCE.md` AC-0.n.

| # | Проверка | Если провал |
| --- | --- | --- |
| S1 | 300 инстансов артбордов из одного `.riv` на одном WebGL2-canvas, 60 fps | укрупнить примитивы (один `Card` вместо Surface+Text), лимит узлов |
| S2 | своя VM instance на каждый инстанс, запись свойства видна в следующем кадре | **no-go** архитектуры; план Б из IDEA (`openui-unreal`) — решают люди ⚠ R-11 |
| S3 | `Fit.layout`: артборд с Rive Layouts тянется под произвольный rect | фиксированный размер со scale, отступы токенами вручную |
| S4 | чтение высоты текста при заданной ширине | `measure` через canvas + `.ttf` |
| S5 | pointer-события в state machine через advanced API | hover/press через VM-булевы из хоста |
| S6 | второй `.riv` и пересоздание 300 инстансов < 150 мс | прогрев файлов тем заранее |
| S7 | экспорт `.riv` без заставки на текущем тарифе Rive (люди) | оплатить тариф на месяц сразу |
| S8 | (P3, не блокирует) Y вершин пути из чисел VM; списки VM instances из кода | линии — ломаная из `Segment` |
| L1p | `lang-core`: стриминговый парсер, API renderer runtime, позиции неразрешённых ссылок, `statementId`, генерация `spec.json` | порт адаптера из исходника `svelte-lang` (ADR) ⚠ R-12 |
| Y1 | `yoga-layout`: инициализация в браузере и Node, 300 узлов < 4 мс | кеш measure, упрощение дерева |
| LLM | стрим провайдера из Node и браузера (CORS), разбор вывода `spec.json` | реплеи остаются, live — через другой провайдер ⚠ R-19 |

Пробный `.riv` (артборды `Surface`, `Text`, `Button` с Layouts, VM, `SM`, триггерами и второй файл другого
цвета) делает человек unwinned в первые часы M0 ⚠ R-2. Пока его нет, S1/S6 можно гонять на любом публичном
`.riv` (допущение), Core развивается против `debug/canvas2d`.

## 11. Демо-видео и подача (люди)

### 11.1 Раскадровка ~60 с (IDEA §6)

Без вступлений, визуальный хук в первые 5 с, исходник OpenUI Lang — компактной колонкой сбоку.
- **0:00–0:08 — хук и хойстинг.** Пустой холст, запрос «Разбор выручки за Q4 с прогнозом и калькулятором
  сценариев»; дышащие призраки под ещё не пришедшие блоки, затем карточки, метрики и графики выпрыгивают с
  пружиной, цифры набегают.
- **0:08–0:18 — интерактив во время стрима.** Низ ещё стримится; печатаем в поле формы и тянем слайдер сценария —
  график и KPI пересчитываются через `$state`, фокус и курсор на месте.
- **0:18–0:28 — патч.** «Покажи разбивку по неделям»: в колонке кода 3–4 изменённые строки, график морфится на
  месте без моргания.
- **0:28–0:44 — hot-swap `.riv`.** Перетаскиваем другие киты: Retro Arcade → Studio Blueprint → Tactical HUD;
  меняются геометрия и физика, текст и слайдеры целы.
- **0:44–0:53 — нативное окно** без браузера и WebView: тот же `.riv` и стрим (только если go, §9).
- **0:53–1:00 — доверие.** Зелёный conformance 1.0, галерея компонентов, ссылка на песочницу без ключа, слоган.

### 11.2 Definition of Done подачи

- Песочница по публичной ссылке: реплеи без ключа, скорость, 2–4 темы, drop своего `.riv`, колонка исходника.
- Conformance: отчёт N/N для L1 (и L2, если готово), ссылка в README.
- Галерея поддержанных компонентов, список неподдержанных в README.
- `kits/` с `.rev` и `KIT.md`: дизайнер перерисовывает примитив и проверяет в песочнице.
- Нативное окно — если прошло go/no-go.
- README: `npm i && npm run dev`, архитектура в 5 строк, гифка hot-swap.
- Видео ~60 с по §11.1.
- Build на burnthechat.com (трек Renderer, флажок Leaderboard), пост в X/LinkedIn с `@openuidev` и ссылкой на
  build, тиммейт отмечен. Пакет `openui-rive` опубликован в npm (люди, токен).

## 12. Риски

| Риск | Вероятность | Что делаем |
| --- | --- | --- |
| Rive не тянет архитектуру (S2) | низкая | план Б (IDEA: `openui-unreal`); решение не позже 2026-12-17 22:00Z, люди |
| 82 компонента не успеваем | средняя | T1 обязателен, T3 по остатку, Fallback не даёт падать; честный список покрытия в README |
| Моушн выглядит дёшево | средняя | 2 выверенные темы лучше 4 сырых; тема 4 режется первой |
| Нативка не собирается | высокая | таймбокс, вырезаем без ущерба для веба |
| Высоту текста не прочитать из Rive | средняя | measure через canvas + `.ttf` |
| Перерасход на интеграцию | средняя | контракт с первых часов, canvas2d и JSON-сцены |
| Судьи считают «просто canvas» | средняя | DOM-зеркало, нативное окно, conformance-отчёт, ремиксуемый кит ⚠ R-17 |
| Ручная работа в Rive — узкое место (один человек) | средняя | серые коробки v0 к M1, тема 4 режется первой ⚠ R-2 |
| Бесплатный экспорт Rive с заставкой | средняя | тариф на время проекта (S7) |
| WebGL2/Rive не работают в headless CI | средняя | AC-0.4; иначе e2e хоста локально, CI — unit ⚠ R-18 |

## 13. Исходное деление ТЗ (справка)

ТЗ §9 делило работу между людьми (A — Core & Platform, 51 ч; B — Rive & Motion, 52,5 ч): A1 репо/Vite/деплой 2,
A2 контракт + canvas2d 2, A3 lang-core 6, A4 Yoga 5, A5 сцена 4, A6 T1 5, A7 T2+T3 10, A8 conformance 5, A9 промпт/
live/патчи 4, A10 запись стримов 2, A11 UI песочницы 4, A12 README/npm/пост 2; B1 спайк 5, B2 `KIT.md` 1,5, B3 кит
Editorial 10, B4 host 7, B5 ввод 5, B6 кит-лоадер 4, B7 темы 2–4 9, B8 нативка 7, B9 видео 4. P3 сверх плана: A13
выбор цельного артборда 2–3, A14 данные на компонент ~0,5, B10 цельные артборды базы ~1–1,5 на компонент (6–8 на
демо-набор), B11 то же в темах 2–4 и `Backdrop`/`Overlay` 2–3 на тему. Ежедневный синк в начале дня: что сломано
в интеграции. Агентское деление по машинам и ручная работа людей — `PHASE0.md` ⚠ R-9.

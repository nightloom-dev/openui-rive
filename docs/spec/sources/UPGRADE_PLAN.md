# План усиления `openui-rive` — подробное описание изменений

> Документ фиксирует согласованный пакет изменений для репозитория `/data/Code/Team/openui-rive` (трек **Renderer**, Burn The Chat Hackathon).
> Составлен по результатам аудита реального кода (`/data/Code/Team/openui-rive`), инвариантов (`INVARIANTS.md`, `OWNERS`, `deps.allow`) и анализа конфликтов между рычагами усиления.

---

## 1. Цель и новое позиционирование

### Диагноз текущей версии
Сейчас проект силён инженерно (`71/71` conformance `59 L1 + 12 L2`, `60 fps @ 300 nodes` на Intel UHD 620, hot-swap `53–88 мс`), но **визуально и продуктово выглядит как веб-канвас с 4 цветовыми темами и скелетами**:
- все 4 кита сгенерированы кодом (`kitgen`) на одном шрифте `Noto Sans`, Rive Editor не участвует;
- призраки (`Ghost`) включены по умолчанию (`src/modules/core/scene/core.ts:27`), что прямо нарушает `MUST`-правило §4.5 спеки OpenUI Lang 1.0 (*«No placeholders»*);
- в `82/82` есть сразу заметные дыры (валидация форм не рисуется, `Icon` — пустой блок `2×2`, `LineChart` из повёрнутых палок `Segment`, нет выделения текста в `Input`, нет `area`/`stacked`);
- npm-пакет экспортирует только `Core` без Rive-хоста;
- лендинг и README устарели (`Placeholder landing`, `L2 in progress`, `Core does not fill event yet`).

### Новое позиционирование
> **Рендерер OpenUI Lang 1.0, где вся дизайн-система — и даже новые интерактивные компоненты для LLM — это один переносимый файл `.riv`. Модель пишет структуру. Дизайнер в Rive Editor владеет графикой, физикой, графиками и кастомными компонентами — без единой строчки кода.**

### Скоуп: что берём и что сознательно режем

| Направление | Статус | Роль |
|---|---|---|
| **WP-1 (Р6):** Добивка `82/82`, `ghosts: false`, `openui-rive/web`, 100k+ Scene Fuzzer, README | **Обязательно** | Закрывает *Spec coverage* и *The code*, убирает все очевидные баги на демо. |
| **WP-2 (Р3):** `Stream` / `Query` / `Mutation` как входы State Machine + GPU reveal | **Обязательно** | Закрывает *Streaming quality* строго по спеке §4.5. |
| **WP-3 (Р1):** Любой `.riv` → авто-`LibrarySpec` → новый компонент OpenUI без кода | **Обязательно** | Главный дифференциатор, физически невозможный в React и у остальных 88 рендереров. |
| **WP-4 (Р2):** Замкнутый цикл «Rive Editor ⇄ Live OpenUI» (`.rev` + Watch `.riv`) | **Обязательно** | Убивает возражение «это просто генератор тем на коде». |
| **WP-5 (Р4):** Единый векторный `Chart` с морфом `Bar ↔ Line`, 3 разных кита + Rive Audio | **Обязательно** | Визуальный уровень продакшна + яркий стоп-кадр на патче. |
| **WP-6 (Р7):** Новый Playground, `Stream X-Ray`, 3-up сравнение китов, Landing, 60-сек видео | **Обязательно** | Упаковка для первых 15 секунд судейства и тест без API-ключа. |
| **WP-7 (Р5-Б):** Нативное десктоп-окно (C++/Flutter) поверх плоской `Scene` | **Опционально (только после WP-1..WP-6)** | Только как чистый proof-of-portability; при отказе — вычистить все упоминания C++ из README/IDEA. |
| **Р5-А** (переписывание дерева на Rive Artboard Lists + Rive Layouts) | **Исключено** | Ломает контракт, скролл-куллинг, 60 FPS (падало до 14–22 FPS в `rive.md:83`), фаззер и 3-up. |
| **Monid**, LLM-генерация тем через `kitgen`, компиляция в автономный `.riv` | **Исключено** | Размывают фокус и не усиливают шансы в треке `Renderer`. |

---

## 2. Базовые архитектурные решения (до начала реализации)

Все правки обязаны сохранить инварианты из `docs/architecture/INVARIANTS.md` и границы владения из `OWNERS` (`naezo`: `root`, `contract`, `core`, `debug`, `conformance`; `unwinned`: `web`, `llm`, `playground`, `kits`, `native`).

### 2.1. Новые / обновляемые ADR
Перед добавлением зависимостей или изменением контракта оформить ADR (для `verify:deps-allowlist` и `INV-2`/`INV-3`):
1. **ADR-0013 (Contract v1):** расширение `src/contracts/index.ts` под `Custom`, `Chart`, `Icon`, `vmChange`/`vmEvent`, `selectionEnd`, `justPatched`, `StreamTelemetry` и дефолт `ghosts: false`.
2. **ADR-0014 (Hybrid Kit Pipeline):** разделение ролей между `kits/kitgen/` (21 базовый примитив, 3 OFL-шрифта + `metrics.json`) и **Rive Editor / Rive CLI** (`.rev` исходники для hero-артбордов, partial overrides и кастомных `.riv`-компонентов).
3. **ADR-0015 (Package Web Entry):** публикация `openui-rive/web` и добавление `@rive-app/webgl2-advanced` в `peerDependencies` (или опциональный субпакет).
4. **ADR-0016 (Fonts & Icons Assets):** добавление 3 OFL-шрифтов и глиф-шрифта иконок (Lucide / Tabler OFL) в `kits/kitgen/fonts/` с сохранением лицензий.

### 2.2. Точечные изменения контракта (`src/contracts/index.ts`)
Без удаления существующих 21 `PRIMITIVES` (чтобы все старые сцены, `debug/canvas2d` и тесты остались совместимы):

1. **Новые примитивы в `PRIMITIVES`:**
   - `'Chart'` — единый векторный график (`kind: 'bar' | 'line' | 'area'`, `variant: 'grouped' | 'stacked' | 'natural' | 'linear' | 'step'`, `series` + `labels` + `xLabel`/`yLabel` в структурированном поле `node.chart`). Ключ `statementId` остаётся стабильным при патче `BarChart ↔ LineChart ↔ AreaChart` — это разрешает физический морф без нарушения инварианта «один ключ = один примитив».
   - `'Custom'` — произвольный `.riv`-компонент, зарегистрированный в рантайме (имя артборда + ID файла `.riv` в `node.custom`, произвольные VM-свойства в `node.props`).
   - `'Icon'` — векторная иконка по имени (глиф из встроенного OFL-шрифта иконок или артборд `Icon` в ките).
2. **Расширение `SceneNode`:**
   - `justPatched?: boolean` — выставляется на 1 цикл патча для узлов, чей `statementId` был изменён в `applyPatch`.
   - `chart?: ChartPayload` — типизированные данные серий, подписей и осей для примитива `Chart` (чистый JSON, без Rive).
   - `custom?: { component: string; artboard: string; aspectRatio?: number }` — привязка к кастомному `.riv`-компоненту.
   - `selectionEnd?: number` в `Input.props` (или в `HostEvent.input`) — для отрисовки выделения текста.
3. **Расширение `Scene`:**
   - `stream?: { phase: 'idle' | 'streaming' | 'stalled' | 'settled' | 'error'; patchedKeys?: string[] }` — базовая телеметрия стрима для глобальной VM `Stream`.
4. **Расширение `HostEvent`:**
   - `{ type: 'input'; key: string; value: string; caret: number; selectionEnd?: number }`
   - `{ type: 'vmChange'; key: string; prop: string; value: string | number | boolean }` — обратная запись из ViewModel кастомного `.riv`-компонента в `$state` (`Core`).
   - `{ type: 'vmEvent'; key: string; event: string; payload?: Record<string, unknown> }` — Rive Events → OpenUI Actions (`@ToAssistant`, `@Run`, кастомные действия).
5. **Чистый JSON-дескриптор кастомных компонентов (сохраняет `INV-10` — `Core` не импортирует Rive):**
   ```ts
   export interface CustomComponentProp {
     name: string;
     type: 'string' | 'number' | 'boolean' | 'enum' | 'trigger' | 'image';
     enumValues?: string[];
     bindable?: boolean; // writable → $binding<T>
     defaultValue?: string | number | boolean;
     description?: string;
   }

   export interface CustomComponentSpec {
     name: string;          // имя в OpenUI Lang, например "Gauge"
     artboard: string;      // имя артборда в .riv
     description?: string;
     aspectRatio?: number;  // из bounds артборда, чтобы Yoga не сплющивал виджет
     defaultHeight?: number;
     props: CustomComponentProp[];
     events?: string[];     // имена Rive Events / triggers для действий
   }
   ```
   - `CoreOptions.customComponents?: CustomComponentSpec[]` + метод `core.registerCustomComponents(specs: CustomComponentSpec[]): LibrarySpec`, возвращающий расширенную `LibrarySpec` (для немедленной пересборки системного промпта).
   - `CoreOptions.ghosts`: дефолт меняется с `true` на **`false`** (призраки включаются только явно — в диагностическом режиме `Stream X-Ray`).
6. **Расширение `KitTokens`:**
   - `bg?: number` (ARGB цвет фона холста из глобальной VM `Tokens`, чтобы убрать хардкод таблицы `BG` в `playground/main.ts:16`).

### 2.3. Разделение ролей `kitgen` ↔ Rive Editor (снятие конфликта)
- **`kits/kitgen/`** остаётся единственным генератором **21 базового примитива** (с 3 разными OFL-шрифтами, шрифтом иконок, `metrics.json` и байт-воспроизводимым CI).
- **Rive Editor (`.rev` + `.riv`)** используется для:
  1. **hero-артбордов** ключевых OpenUI-компонентов (`Card`, `Stat`, `Tabs`, `Slider`, `Table` — `KIT.md:26-28` уже разрешает артборды по именам OpenUI-компонентов);
  2. **1–2 редактируемых kit-override файлов** (`kits/sources/*.rev` → partial override поверх базового кита, механизм уже реализован в `src/modules/web/kit/index.ts:84-87`);
  3. **кастомных `.riv`-компонентов** для WP-3 (`Gauge.riv`, `Rating.riv`, `MoodCard.riv` + их `.rev`).

---

## 3. Спайки первого этапа (выполнить до основного кода)

Четыре короткие проверки (по 30–60 мин) с жёстким правилом Go / Fallback:

| # | Что проверяем | Критерий Go | Fallback при No-Go |
|---|---|---|---|
| **S-A** | Чтение и отслеживание изменений VM-свойств (число/строка/bool/enum) и Rive Events в `@rive-app/webgl2-advanced 2.60.0` (для WP-3) | Хост видит изменение VM, сделанное State Machine по клику/перетаскиванию внутри `.riv` | Опрос записываемых VM-свойств раз в кадр (`diff` с предыдущим значением в `host.frame`) |
| **S-B** | Загрузка `.riv`, экспортированного из актуального **Rive Editor** / **Rive CLI (RML)** (включая Text Modifiers и Audio), в `webgl2-advanced 2.60.0` | Файл открывается без `Bad header`, рендерится без водяного знака, SM и VM работают | Обновить `@rive-app/webgl2-advanced` через ADR (перепроверив `saveClipRect` и `kitgen` key table); для текста — fallback на пословный reveal |
| **S-C** | Векторный морф `Chart` (`Bar ↔ Line/Area`) на WebGL2: `makeRenderPath`/`drawPath` в Rive Renderer vs Rive Scripting (Luau) / bound path vertices | Плавный 60 FPS морф на Intel UHD 620, корректный `stacked`, `natural`/`step`, заливка `area`, `clip` | Использовать низкоуровневый `rive.makeRenderPath()` + `renderer.drawPath()` прямо в Rive Renderer на том же WebGL2-контексте (100% GPU, векторное сглаживание, предсказуемые 60 FPS) |
| **S-D** | Бюджет кадров на Intel UHD 620 (`playground/bench`, 300 узлов) с включённым Text reveal и hero-артбордами | `≥ 58 fps` в scroll и `all=1`, `hot-swap < 120 ms` | Отключать Text Modifier / reveal-анимацию сразу при `reveal === 1`; включать посимвольный reveal только для активного потока (`streaming`), не для 300 статичных строк сразу |

---

## 4. Детальный план изменений по рабочим пакетам

---

### WP-1 (Р6): Закрытие дыр `82/82`, дефолт `ghosts: false`, реальный `npm`-пакет, 100k+ Scene Fuzzer и «Стена доказательств»

**Цель:** убрать любое место, где судья-разработчик за 30 секунд поймает недоделку или расхождение со спекой.

#### 4.1.1. `Core` и компоненты (`src/modules/core/`)
1. **Дефолт `ghosts: false` (`src/modules/core/scene/core.ts:27`):**
   - Заменить `const ghosts = opts.ghosts !== false;` на `const ghosts = opts.ghosts === true;`.
   - Проверить и обновить тесты, где ожидался дефолт `true` (передавать `{ ghosts: true }` явно в тестах призраков).
2. **Валидация форм (`src/modules/core/components/forms.ts:18-48`, `forms2.ts`):**
   - Подключить валидацию `rules` (используя `createFieldValidator` / правила из `@openuidev/lang-core`, без самописных расхождений со спекой).
   - Пробрасывать реальное `invalid: boolean` в `Input` / `TextArea` / `Select` / `DatePicker` (после `blur`, ввода или попытки `submit`).
   - В `FormControl` выводить строку ошибки (красный `Text` стиля `caption`, `tone: 'negative'`) под полем, заменяя или дополняя `hint`, и блокировать `submit` формы при наличии ошибок.
3. **Настоящие векторные иконки (`src/modules/core/components/content.ts:60-69`, `kits/`):**
   - Вместо пустого `{ id: '', style: { w: 2, h: 2 } }` в `Icon` выдавать узел `{ primitive: 'Icon', props: { name, tone, size } }`.
   - В `IconButton` отображать иконку рядом с подписью (или иконку без текстового имени, если `label` не задан).
   - Поддержать маппинг популярных имён иконок (Lucide, ~120–150 базовых имён + нейтральный fallback-глиф) через встроенный OFL-шрифт иконок в китах.
4. **Inline-Markdown (`src/modules/core/components/text.ts:8-51`):**
   - Перестать схлопывать `strong`, `em`, `codespan`, `link` в плоский текст: сохранять сегменты (`runs` или аккуратная раскладка в `Text` / выделение ссылок кликабельными через `@OpenUrl`). Минимум: жирный, inline-код и кликабельные ссылки должны визуально различаться.
5. **Графики — полнота параметров (`src/modules/core/components/data.ts:90`, `charts.ts`):**
   - Реализовать `variant: 'stacked'` для `BarChart` и `HorizontalBarChart`.
   - Отрисовывать `xLabel` / `yLabel` и легенду серий.
   - `AreaChart` больше не равен `LineChart` — рисует полупрозрачную векторную заливку до базовой линии.
6. **Интерактивные детали (`src/modules/core/components/layout3.ts:39-100`, `data.ts:40`):**
   - `Table`: выравнивание числовых колонок (`Col.type === 'number'`) по правому краю.
   - `Carousel`: плавный слайд-переход (анимация сдвига/пружины по оси X при смене слайда) + поддержка горизонтального свайпа/клавиш `←`/`→`.
   - `ImageGallery`: открытие выбранного изображения в `Modal`-лайтбоксе по клику.
7. **Протокол контекста и восстановления (`]]>openui:content/context/end`):**
   - Добавить утилиту парсинга/сериализации блоков `openui:content` / `openui:context` в `src/modules/core/` (или `src/modules/llm/`), чтобы песочница умела сохранять и восстанавливать состояние форм + делиться ссылкой с состоянием.

#### 4.1.2. Ввод и выделение текста (`src/modules/web/input/text.ts`, `src/modules/web/host/index.ts`, `kits/`)
- В `text.ts:37-55` передавать и `caret = el.selectionStart`, и `selectionEnd = el.selectionEnd`.
- В `write()` сохранять выделение, а не схлопывать его в `setSelectionRange(caret, caret)`.
- Поддержать `Cmd/Ctrl+A`, `Shift+Arrows`, двойной клик (выделение слова) и отрисовку прямоугольника выделения (`selStartX`, `selEndX`) в примитиве `Input` (через VM-свойства или векторный слой хоста).

#### 4.1.3. Полноценный npm-пакет (`package.json`, `vite.lib.config.ts`, `tsconfig.lib.json`, `src/index.ts`)
- Добавить второй экспорт **`openui-rive/web`** (`src/web.ts` → `dist-lib/web.js` + `dist-lib/web.d.ts`):
  ```ts
  import { mount } from 'openui-rive/web';

  const ui = await mount(canvas, { kit: 'atelier' });
  await ui.stream(response.body); // ReadableStream<Uint8Array | string> или AsyncIterable<string>
  ```
- Добавить Web Component **`<openui-rive kit="atelier">`**, работающий drop-in (в т.ч. из CDN/ESM).
- Перенести `@rive-app/webgl2-advanced` в `peerDependencies` (`optional: true`), чтобы `openui-rive` (только `Core`) оставался лёгким без Rive, а `openui-rive/web` сразу давал готовый Rive-хост.
- Поставлять мини-бандл дефолтного кита (`kits/atelier.riv` + `metrics.json`) в `files` пакета (или грузить по URL), и обновить `examples/vite-q4` + `scripts/pack-check`, чтобы они проверяли реальный Rive-рендер из tarball, а не только Canvas2D.

#### 4.1.4. 100 000+ дифференциальный фаззер уровня Rive-сцены (`tests/core/fuzz-scene.test.ts`, `tests/web/fuzz-hotswap.test.ts`)
- **Фаззер Core-сцены:** генератор случайных валидных и битых программ OpenUI Lang (формы, `$state`, `@Each`, графики, патчи, вложенные карточки) → прогон по случайным разбиениям на чанки (включая разрыв внутри токенов и UTF-8 границ):
  - инвариант 1: `sceneProblems(scene) === []` на **каждом** промежуточном чанке;
  - инвариант 2: финальная `Scene` после стрима побайтово/структурно **равна** `Scene` от `reset(fullText)` (batch);
  - инвариант 3: **`0 remounts`** — ни один существующий `key` не меняет `primitive` и не пропадает/пересоздаётся между чанками;
  - инвариант 4: пользовательский ввод (`input`/`change`/`click`), выполненный посреди стрима, сохраняется в `state()` после `end()` и после `applyPatch`.
- **Фаззер Hot-Swap:** случайная точка посреди стрима + ввод в поле + вызов `setKit()` → проверка, что `state()`, `focusedKey()`, значение поля, все ключи и `sceneProblems` сохранены, и нет утечек (`created` растёт строго на число узлов, `exiting` очищается).
- Вывести счётчик прогнанных проверок (`100 000+` в nightly/report, быстрый срез `5 000` в `npm test`) в отчёт `/playground/report/`.

#### 4.1.5. «Стена доказательств» (`README.md`, `playground/report/`)
- Сразу под заголовком `README.md` разместить компактную таблицу фактов с точной командой воспроизведения на каждую строку:
  - `71/71 Conformance (59/59 L1 + 12/12 L2)` — `npm run conformance`
  - `82/82 OpenUI Components` — честная разбивка (полных / с ограничениями)
  - `100 000+ Scene & Hot-Swap Fuzz Checks (0 remounts)` — `npm run fuzz`
  - `60 FPS @ 300 nodes (Intel UHD 620)` и `53–88 ms Hot-Swap` — `npm run bench`
- Срочно вычистить устаревшие строки в `README.md` (`L2 in progress`, `Core does not fill event yet`, `no Rive editor needed`, `(placeholder)`).

---

### WP-2 (Р3): Стриминг и `Query`/`Mutation` как входы State Machine

**Цель:** превратить транспорт стрима и реактивные состояния OpenUI в дизайнерские входы Rive State Machine.

#### 4.2.1. Глобальная VM `Stream` и поузловая телеметрия (`src/modules/web/host/index.ts`, `kits/KIT.md`)
- Если в `.riv` есть глобальная VM `Stream`, хост каждый кадр обновляет её поля:
  - `phase`: `enum(idle, streaming, stalled, settled, error)`
  - `tokenRate`: `number` (0..1, сглаженный через EMA по скорости входящих байтов — можно привязывать к **1D Blend State** в Rive Editor!)
  - `stalledMs`: `number` (время с последнего чанка при активном стриме)
- На уровне каждого узла (если свойства присутствуют в VM артборда — иначе тихо пропускаем по правилу `KIT.md:56`):
  - `reveal`: `number` (`0..1` — прогресс проявления узла/текста)
  - `justPatched`: `boolean` / trigger `patched` — вспыхивает при обновлении конкретного `statementId` через `applyPatch`
  - `loading` / `refetching`: `boolean` — из `__openui_loading` / `__openui_refetching`
  - `mutationStatus`: `enum(idle, pending, success, error)` — пробрасывается в `Button` привязанной к `Mutation` (внутри SM кнопка сама проходит `spinner → галочка` или `тряска`).

#### 4.2.2. Отслеживание `justPatched` в `Core` (`src/modules/core/scene/core.ts`)
- В `applyPatch(chunk, done)` определять список `statementId`, реально изменившихся при слиянии `mergeStatements`.
- Проставлять `justPatched: true` только тем `SceneNode`, чей ключ начинается с изменённого `statementId` (сброс флага на следующем тике/после отработки триггера в хосте).

#### 4.2.3. Сглаженный темп проявления и GPU-текст (`src/modules/web/host/`)
- В соответствии со спекой (`language.md:579`, *intentional pacing*):
  - добавить опциональный хостовый буфер `pacing` (выключен в `Core`, L1/L2 и фаззере; включён в Playground/демо), сглаживающий рваные сетевые чанки в ровный поток с потолком задержки **≤ 200 мс**;
  - в Playground добавить тумблер **«Jittery network»**, чтобы судья увидел, как рваные пачки токенов превращаются в плавный 60 FPS поток;
  - реализовать плавное посимвольное проявление текста на GPU через **Rive Text Modifiers** (в артбордах из Rive Editor, отключается сразу при `reveal === 1`; запасной путь по результатам спайка S-B — проявление по словам);
  - уважать `window.matchMedia('(prefers-reduced-motion: reduce)')` — мгновенное появление (`reveal = 1`, `enterStagger = 0`) без трясок и пружин.

---

### WP-3 (Р1): Любой `.riv` → новый компонент OpenUI без кода (`.riv → LibrarySpec → LLM`)

**Цель:** создать главный 15-секундный нокаут — перетащил `.riv` из Rive Editor или Rive Marketplace → LLM сразу стримит его в OpenUI Lang с двусторонним `$state`.

#### 4.3.1. Инспектор `.riv` (`src/modules/web/kit/inspect.ts`)
Функция `inspectRivComponent(file: File, options?: { name?: string; sidecar?: Partial<CustomComponentSpec> }): CustomComponentSpec[]`:
1. Проходит по артбордам файла (игнорируя служебные, если указан главный, или беря первый артборд с default ViewModel).
2. Читает `file.defaultArtboardViewModel(ab)` и `vm.getProperties()`:
   - маппит типы Rive → `CustomComponentProp['type']` (`string`, `number`, `boolean`, `enumType` + чтение значений enum, `trigger`, `image`);
   - если у VM есть строковое свойство `_doc` (или рядом лежит sidecar `*.openui.json`), подтягивает человекочитаемое описание компонента и аргументов для системного промпта LLM;
   - по умолчанию считает записываемыми (`bindable: true`) поля `value`, `checked`, `selected`, `rating`, `progress` (и все поля, помеченные в sidecar / префиксом) → они получают тип `$binding<T>` в сигнатуре;
   - читает естественные размеры артборда (`ab.width`, `ab.height`) → `aspectRatio = w / h`, `defaultHeight`.
3. Сохраняет `File` в реестре кастомных `.riv` хоста (`CustomRegistry`), привязанный по имени компонента.

#### 4.3.2. Расширение `LibrarySpec` и рендер в `Core` (`src/modules/core/runtime/library.ts`, `src/modules/core/scene/core.ts`, `src/modules/core/components/index.ts`)
1. Функция `extendLibrarySpec(base: LibrarySpec, customs: CustomComponentSpec[]): LibrarySpec`:
   - для каждого `spec` формирует JSON Schema `$defs[spec.name].properties` в детерминированном порядке;
   - строит `signature` формата `Gauge(value: $binding<number>, label?: string, status?: "ok" | "warn" | "crit")` — `makeLibrary()` (`src/modules/core/runtime/library.ts:10`) **уже** автоматически помечает `$binding<...>` через `markReactive` без Zod!
   - добавляет `description` (из `_doc` / sidecar или автогенерированное описание по именам свойств и enum-значений).
2. В `components/index.ts`: если компонент есть в `customComponents`, строится `VNode`:
   - `primitive: 'Custom'`, `custom: { component: spec.name, artboard: spec.artboard, aspectRatio: spec.aspectRatio }`;
   - каждое `$binding`-свойство связывается с `$state` через `ctx.field(el, prop.name, prop.name)`;
   - обработчик `on.vmChange = (prop, value) => fields[prop].set(value)`;
   - обработчик `on.vmEvent = (event, payload) => ...` (вызов привязанного OpenUI action из props, например `onAction` / `onSubmit`).
3. При вызове `core.registerCustomComponents(specs)` пересобирается `Library` и возвращается новая `LibrarySpec` (её сразу получает `buildSystemPrompt(library)` в `src/modules/llm/prompt.ts`).

#### 4.3.3. Хост и двусторонний `$state` (`src/modules/web/host/index.ts`)
1. При отрисовке узла `primitive === 'Custom'` хост берёт артборд из `CustomRegistry` (не из 21 базового примитива), масштабирует с `Fit.contain` / `Fit.layout` в `node.rect` и биндит все `node.props` в его `ViewModelInstance`.
2. **Обратная связь Rive → OpenUI `$state`:**
   - при `pointerDown/Move/Up` на узле `Custom` события пробрасываются в его `StateMachineInstance`;
   - на каждом кадре (или через callback подписки VM по результатам спайка S-A) хост проверяет значения bindable-свойств VMI: если значение изменилось изнутри Rive (не из `Core`), хост шлёт `core.dispatch({ type: 'vmChange', key, prop, value })` → `$state` обновляется → соседние стандартные компоненты (`BarChart`, `Stat`, `TextContent`, `Callout`) мгновенно реагируют;
   - Rive Events / triggers из SM конвертируются в `core.dispatch({ type: 'vmEvent', key, event, payload })`.

#### 4.3.4. Встроенная библиотека демо-компонентов (работает без API-ключа)
Положить в `kits/components/` 3 готовых вылизанных `.riv` (с чистой лицензией и их `.rev`-исходниками):
1. **`Gauge.riv`** — интерактивный аналоговый прибор / регулятор (`value: $binding<number>`, `label: string`, `unit: string`, `zone: enum(safe, warn, danger)`): крутишь стрелку мышкой → `$state` пересчитывает финансовый прогноз и двигает `Chart` рядом.
2. **`Rating.riv`** — живой 5-звёздочный контрол с физикой пружин (`rating: $binding<number>`, `submitted: boolean`, event `onRate`).
3. **`StatusMascot.riv`** (или интерактивный контрол состояния, реагирующий на курсор и статус формы: `mood: enum(idle, happy, alert, thinking)`, `focusField: boolean`).
- Для каждого добавить **готовый оффлайн-реплей** в `playground/streams/` (чтобы судья без API-ключа кликнул «Drop `Gauge.riv`» и сразу увидел стриминг этого компонента в OpenUI Lang) + полная поддержка живой LLM при вводе API-ключа.

---

### WP-4 (Р2): Замкнутый контур «Rive Editor ⇄ Live OpenUI»

**Цель:** доказать на деле, что `.riv` — это живой дизайнерский артефакт из Rive Editor, а не замаскированный CSS-генератор.

1. **Реальные `.rev`-исходники в репозитории (`kits/sources/`):**
   - `atelier-heroes.rev` (hero-артборды `Card`, `Stat`, `Tabs`, `Slider`, `Button` с настоящей хореографией и пружинами в Rive Editor);
   - `button-override.rev` (минимальный стартер на 1–3 артборда — для демонстрации частичного override);
   - `.rev` для кастомных компонентов WP-3 (`Gauge.rev`, `Rating.rev`, `StatusMascot.rev`).
   - Опубликовать стартер в **Rive Marketplace** (Community) и дать в `README.md` и песочнице прямую кнопку **`Remix in Rive Editor`**.
2. **Rive CLI / RML сборка (если спайк S-B прошёл Go):**
   - Добавить скрипт `npm run kit:build-rml` для воспроизводимой сборки `.riv` (без водяного знака) и `.rev` из RML-исходников там, где это упрощает поддержку.
3. **Кнопка `Watch local .riv` в Playground (`playground/watch.ts`):**
   - Использует File System Access API (`showOpenFilePicker` + лёгкий polling `file.lastModified` каждые 300 мс — работает локально и на GitHub Pages в Chromium без бэкенда!).
   - Как только дизайнер жмёт Export в Rive Editor поверх выбранного файла → песочница автоматически подхватывает новые байты и вызывает `host.setKit(...)` за `< 100 мс` без потери `$state`, введённого текста и скролла.
   - В `npm run dev` дополнительно подключить мини-плагин Vite для мгновенного WebSocket HMR при сохранении `kits/*.riv`.
4. **Защита от «поехавших» шрифтов при пользовательском `.riv`:**
   - Если дропнутый `.riv` пришёл без `.metrics.json` — не молчать, а явно сообщать в тосте (`using base metrics; drop .metrics.json for custom font`) и для `Custom`-компонентов всегда опираться на их `aspectRatio`, а не на метрики текста.

---

### WP-5 (Р4): Векторные графики с морфом `Bar ↔ Line`, 3 структурно разных кита и Rive Audio

**Цель:** визуальный скачок до уровня лучшего UI-демо на всём хакатоне.

#### 4.5.1. Единый векторный `Chart` с физическим морфом
- В `src/modules/core/components/data.ts` и `charts.ts`:
  - `BarChart`, `LineChart`, `AreaChart` возвращают примитив `'Chart'` с единым стабильным ключом `statementId` (обёрнутым в `Surface` + подписи осей + легенду).
  - Сохранить поддержку `Bar` / `Segment` / `Dot` в `PRIMITIVES` и `debug/canvas2d` для обратной совместимости (например, для `RadarChart`, `ScatterChart`, `SingleStackedBarChart` и старых фикстур).
- В `src/modules/web/host/chart.ts`:
  - Реализовать GPU-векторный рендер `Chart` (по итогам спайка S-C: либо через Rive Scripting / bound vertices, либо через `rive.makeRenderPath()` + `renderer.drawPath()` прямо на WebGL2-канвасе Rive Renderer).
  - Поддержать:
    - плавные кривые (`natural` — Catmull-Rom / cubic Bezier, `linear`, `step`);
    - градиентную/полупрозрачную заливку для `area`;
    - честный `stacked` для нескольких серий;
    - **физический морф при смене `kind` на том же `key`** (`BarChart → LineChart` или `LineChart → AreaChart` при патче): за 450 мс с пружинной кривой из `Tokens` верхние грани столбцов стягиваются в вершины кривой, а тела столбцов растворяются в заливку `area` / линию.
  - Добавить в `playground/streams/` коронный патч-реплей *«Show it as a line»* (3 строки OpenUI Lang поверх `BarChart`).

#### 4.5.2. Три контрастных кита вместо четырёх параметрических копий
Убрать `arcade` (клон `OpenUI Arcade`, набранный `Noto Sans`) и пересобрать 3 бескомпромиссных кита со **своими OFL-шрифтами**, своей геометрией и своей грамматикой движения:

| Кит | Шрифт (OFL) | Визуальный язык | Фирменная физика / Rive-фичи |
|---|---|---|---|
| **`Atelier`** *(флагман по умолчанию)* | **Inter** / **Plus Jakarta Sans** + **JetBrains Mono** для `code` | Чистый светлый продакшн-UI (Linear / Apple-уровень), выверенная типографика, тонкие границы | Мягкие пружины (`stiffness: 220, damping: 24`), одометр на `Stat`, перетекающий индикатор `Tabs`, hero-артборды из Rive Editor |
| **`Blueprint`** | **IBM Plex Mono** / **JetBrains Mono** | Инженерный чертёж (глубокий синий `#0f2e66`, меловые линии, размерные метки) | Прорисовка рамок по `Trim Path` при появлении, чёткая техническая кинематика, линейный stagger |
| **`Hardware`** | **Space Grotesk** + **JetBrains Mono** | Тёмный тактильный прибор (матовый графит `#121417`, металлические акценты, янтарный/бирюзовый LED) | Физические фейдеры, 2D Joystick блик от курсора, тугая пружина с микро-отдачей, **Rive Audio Events** (тактильные клики и реле) |

#### 4.5.3. Rive Audio (опционально)
- Вшить короткие чистые CC0 микро-звуки (клик кнопки, щелчок переключателя, мягкое завершение `Mutation`, редкий акцент завершения стрима) прямо в `.riv`-файл `Hardware` (и минималистичный звук в `Atelier`).
- **По умолчанию звук выключен** (`muted: true`, без автоплея и без озвучки каждого токена); включается одной заметной кнопкой **`Sound`** на верхней панели. При смене `.riv` меняется и саунд-дизайн.

---

### WP-6 (Р7 + Упаковка): Новый Playground, `Stream X-Ray`, 3-up сравнение и Landing

**Цель:** судья понимает масштаб проекта за 5 секунд и может лично проверить каждый тезис за 4 клика **без API-ключа**.

#### 4.6.1. Редизайн Playground (`playground/main.ts`, `playground/sandbox.css`)
- **Верхняя полоса:** бренд `openui-rive`, компактные бейджи фактов (`71/71 · 82/82 · 60 FPS · 0 remounts` с кликом на отчёт) и главные переключатели:
  - выбор сценария (вверху самые сильные: `Interactive Dashboard + Patch (Bar → Line)`, `Custom .riv Component (Gauge)`, `Live Form + Validation + Mutation`, `Stress 300 nodes`);
  - выбор кита (`Atelier` / `Blueprint` / `Hardware`);
  - кнопка режима сравнения **`3-up`** (3 синхронных вьюпорта с общим стримом и `$state`);
  - кнопка **`X-Ray`**;
  - кнопка **`Sound`**;
  - кнопка **`Watch .riv`**;
  - вторичные настройки (`Speed`, `Jittery network`, `2D Debug`, `Live BYOK key`) — убрать в аккуратную компактную секцию/поповер, чтобы не загромождать первый экран.
- **Левая/нижняя полка «`.riv` Components»:** 3 готовые карточки (`Gauge.riv`, `Rating.riv`, `StatusMascot.riv`) + дроп-зона «Drop any `.riv`». Клик по карточке сразу показывает прочитанную ViewModel-схему, сгенерированную сигнатуру для `LibrarySpec` и запускает живой стрим с этим компонентом.
- **Shareable state:** кнопка «Copy link» кодирует текущий сценарий, кит и `$state` в URL-хэш (используя формат контекста OpenUI).

#### 4.6.2. `Stream X-Ray Inspector` (`playground/xray.ts`)
При включении тумблера `X-Ray`:
1. Поверх WebGL2-холста рисуется лёгкий SVG/Canvas-оверлей с границами `SceneNode.rect`, ключами и бейджем `primitive` (включая `Custom` и `Chart`).
2. **Двусторонняя подсветка:** наведение на строку OpenUI Lang в панели кода подсвечивает все порождённые ею Rive-артборды на холсте, и наоборот — клик/ховер на холсте подсвечивает строку исходника.
3. Живая инженерная телеметрия: **`Remounts: 0`** (проверяется на реальном пуле инстансов хоста), **`Hot-Swap: XX ms`**, FPS, `drawn / total`, шкала чанков стрима.
4. Переключатель **`Show unresolved slots (diagnostic)`** — единственное место, где включается визуализация неразрешённых ссылок (`ghosts: true`), честно помеченная как диагностика, а не режим рендеринга по умолчанию.

#### 4.6.3. Режим сравнения китов (`3-up`)
- Кнопка `3-up` открывает 3 синхронных холста рядом (`Atelier` | `Blueprint` | `Hardware`), подключённых к одному стриму и одному `$state` (у каждого своя Yoga-раскладка под свой шрифт и `Tokens.space`).
- Любое действие судьи в одном вьюпорте (перетаскивание слайдера, ввод текста, патч `Bar → Line`) мгновенно проигрывается во всех трёх.

#### 4.6.4. Полноценный Landing (`landing/index.html`)
- Заменить placeholder на чистую страницу-витрину:
  - заголовок + 1-строчное позиционирование;
  - встроенное превью-видео / интерактивный мини-виджет с морфом и переключением кита;
  - блок «Drop `.riv` → LLM Component» (3-шаговая схема);
  - таблица «Стены доказательств» (`71/71`, `82/82`, `100k+ fuzz`, `60 FPS`, `53–88 ms`);
  - 5-строчный код `npm i openui-rive` + CTA кнопки (`Open Sandbox`, `Conformance Report`, `Remix in Rive`, `GitHub`).

#### 4.6.5. Обновлённая 60-секундная раскадровка видео (3 жирных удара вместо калейдоскопа)
- **0:00–0:08 — Хук:** `3-up` живой стрим (`Atelier` / `Blueprint` / `Hardware` со своими шрифтами), посимвольное проявление, сверху полоса `71/71 · 82/82 · 0 remounts`.
- **0:08–0:18 — Интерактивность и патч-морф:** ввод текста с выделением и валидацией посреди стрима, `Mutation`-кнопка (`loading → ✓`), патч 3 строками → волна `justPatched` и **столбцы `BarChart` физически перетекают в плавную кривую `LineChart`**. Короткая вспышка `X-Ray` (`Remounts: 0`).
- **0:18–0:36 — Главный удар #1 (`.riv → новый компонент для LLM`):** перетаскиваем `Gauge.riv` → инспектор ViewModel + тост `+1 component in LibrarySpec` → LLM сразу стримит `Gauge` внутри стандартной `Card` → крутим стрелку мышкой → соседний `Chart` и `Stat` пересчитываются в реальном времени через `$state`. Ни одной строчки кода.
- **0:36–0:50 — Главный удар #2 (`Rive Editor ⇄ Live OpenUI`):** сплит-экран — слева настоящий Rive Editor, дизайнер меняет форму/пружину кнопки и жмёт Export → справа работающий OpenUI-экран с введённым текстом и `$state` обновляется за `<100 мс` без сброса состояния.
- **0:50–1:00 — Доказательства и код:** `npm i openui-rive` + 5 строк `mount(canvas, { kit }).stream(body)`, таблица (`71/71`, `100k+ fuzz`, `60 FPS`), ссылка на песочницу без API-ключа.
- *(При публикации на X — отметить `@openuidev` и `@rive_app`.)*

---

### WP-7 (Р5-Б, строго опционально): Нативное десктоп-окно

- **Условие старта:** берётся в работу **только** после того, как WP-1..WP-6 полностью готовы, протестированы и прошли `scripts/verify`.
- **Формат:** тонкий хост на C++ (`rive-cpp` + GLFW/Metal/GL) или Flutter Desktop (`rive_native`), потребляющий тот же JSON-поток `Scene` и те же файлы `kits/*.riv` (встраивание QuickJS, чтобы бинарник не требовал установленного Node; либо честный CLI-мост `core-cli` с открытым описанием).
- **Ограничение скоупа:** только демонстрация переносимости одного `.riv` и одного стрима + hot-swap в нативном окне без браузера (не дублировать `X-Ray`, `3-up` и `Watch .riv`).
- **Правило No-Go:** если нативка не собирается чисто с готовым бинарником в Releases — **вырезаем полностью** и удаляем все упоминания C++/desktop из `README.md`, `IDEA.md`, лендинга и видео.

---

## 5. Рекомендуемый порядок внедрения (волны)

```mermaid
flowchart LR
  S["Волна 0: Спайки S-A..S-D<br/>(API Rive 2.60, Rive Editor, Chart morph, FPS)"] --> C["Волна 1: ADR-0013..0016<br/>+ Контракт src/contracts"]
  C --> P1["Волна 2A (naezo):<br/>WP-1 Core + WP-2 justPatched + WP-3 Core + Fuzzer"]
  C --> P2["Волна 2B (unwinned):<br/>WP-3 Rive Inspect/Host + WP-4 Watch/.rev + WP-5 Charts/3 Kits"]
  P1 --> I["Волна 3: Склейка WP-1..WP-5<br/>+ openui-rive/web + pack-check"]
  P2 --> I
  I --> U["Волна 4: WP-6 Playground, X-Ray, 3-up,<br/>Landing, README, 60s Video"]
  U --> G{"Есть запас времени?"}
  G -- "Да" --> N["Волна 5 (опц.): WP-7 Native window"]
  G -- "Нет" --> Done["Финальный Gate + Подача"]
  N --> Done
```

Такая разбивка идеально ложится на `OWNERS`: `naezo` и `unwinned` работают в Волне 2 параллельно, не пересекаясь по файлам и не нарушая `INV-1`.

---

## 6. Чеклист готовности (Definition of Done)

- [ ] `scripts/verify` зелёный (build, lint, `depcruise`, unit/integration, `kit-lint`, e2e, все `INV-1..INV-11`).
- [ ] `npm run conformance` выдаёт `71/71` (`59/59 L1 + 12/12 L2`), `ghosts: false` по умолчанию.
- [ ] `npm run fuzz` проходит `100 000+` проверок сцены и hot-swap с `0 remounts` и `0` нарушений `sceneProblems`.
- [ ] `npm run bench` держит `≥ 58 fps @ 300 nodes` (scroll и `all=1`) и `hot-swap < 120 ms` на Intel UHD 620.
- [ ] `scripts/pack-check` проверяет установку tarball `openui-rive` и реальный рендер через `openui-rive/web` (не только Canvas 2D).
- [ ] `scripts/judge-check` проходит чистый старт за `< 120 s`.
- [ ] Ручной проход судьи **без API-ключа** на GitHub Pages:
  1. На первом экране нет скелетов-призраков и placeholder-текстов.
  2. Патч *«Show as line»* плавно морфит `BarChart → LineChart`.
  3. Переключение `Atelier / Blueprint / Hardware` и `3-up` показывает разные шрифты, геометрию и движение при сохранении `$state`.
  4. Клик по `Gauge.riv` (или дроп своего `.riv`) регистрирует компонент в `LibrarySpec`, стримит его и обновляет соседний график через двусторонний `$state`.
  5. `Watch local .riv` обновляет сцену после экспорта из Rive Editor за `< 100 ms` без потери набранного текста.
  6. `X-Ray` подсвечивает связь `код ↔ артборд` и показывает `Remounts: 0`.
  7. В репозитории и README нет ни одного невыполненного обещания (в т.ч. по нативному окну, если WP-7 не взят).

# ADR-0015: Второй вход пакета `openui-rive/web` — готовый Rive-хост

- Статус: accepted (план усиления человека 2026-12-19, §4.1.3)
- Дата: 2026-12-19
- Машина/автор: naezo
- Задача: openui_rive-b49.11

## Контекст

Пакет `openui-rive` отдаёт только Core и контракт (`src/index.ts`): текст → сцена. Чтобы увидеть пиксели, пользователь
пакета должен сам собрать хост из исходников репозитория. Пример `examples/vite-q4` и `scripts/pack-check` рисуют сцену
отладочным Canvas 2D, а не Rive. Заявленное «`npm i openui-rive` и пять строк» пока не выполняется.

## Варианты

1. Отдельный пакет `openui-rive-web` — вторая публикация, вторая версия, рассинхрон с Core.
2. Rive в `dependencies` основного пакета — Core перестаёт быть лёгким: wasm на 2 МБ тянется и тем, кому нужна только
   сцена (нативный хост, сервер).
3. Второй вход в том же пакете, Rive — необязательная peer-зависимость.

## Решение

Вариант 3.

- `package.json` `exports`: `"."` (Core и контракт, как раньше) и `"./web"` → `dist-lib/web.js` + `dist-lib/web.d.ts`
  (исходник `src/web.ts`).
- `openui-rive/web` экспортирует `mount(canvas, options)` и регистрирует веб-компонент `<openui-rive>`. `mount`
  поднимает рантайм Rive, грузит кит, создаёт Core и хост и возвращает объект с `stream(source)`, `feed`, `end`,
  `reset`, `applyPatch`, `setKit`, `core`, `destroy`. `source` — `ReadableStream<Uint8Array | string>`,
  `AsyncIterable<string>` или `Response`.
- `@rive-app/webgl2-advanced` переходит в `peerDependencies` с `peerDependenciesMeta.optional: true` и остаётся в
  `devDependencies` для сборки и тестов. Версия та же (ADR-0004), `deps.allow` не меняется. В сборке библиотеки он
  external.
- wasm рантайма: по умолчанию с CDN той же версии, что peer-зависимость; опция `wasmUrl` задаёт свой адрес (сборщик,
  офлайн, CSP).
- Кит по умолчанию — байты `editorial.riv` и его metrics внутри отдельного чанка `dist-lib/kit-default-*.js`
  (изменено 2026-12-20, decision openui_rive-byd; было: файлы `dist-lib/kits/` и `new URL(…, import.meta.url)`, который
  ломается в pre-bundling зависимостей и в сборщиках, не следующих за ним). Чанк грузится, только если `kit` не передан;
  без `fetch`, так что CSP без `connect-src data:` не мешает. Опция `kit` — имя встроенного кита либо `{ riv, metrics }`
  (байты или URL). Отдельных `.riv` в tarball нет.
- `scripts/pack-check` и `examples/vite-q4` ставят tarball и рисуют реплей через `openui-rive/web` настоящим Rive;
  e2e AC-24 проверяет это в браузере.

## Последствия

- Вход `"."` не меняется: кто ставил пакет ради Core, ничего не замечает; Rive ему не ставится.
- INV-10 цел: Core и контракт по-прежнему без DOM и Rive; `src/web.ts` — отдельная точка входа поверх модуля web.
- Размер tarball растёт на кит (сотни КБ). Все четыре кита в пакет не кладём — только кит по умолчанию.
- Обновление рантайма Rive — это смена peer-зависимости, то есть мажор пакета; требует ADR, как и раньше.
- Затронутые модули: root (package.json, сборка библиотеки, pack-check), web, playground (пример).

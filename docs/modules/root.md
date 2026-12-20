# Модуль root

- Владелец: naezo (см. OWNERS)
- Пути: `tsconfig.json` `eslint.config.js` `vite.config.ts` `vitest.config.ts` `playwright.config.ts`
  `.longhaul/verify.toml` `.github/` `src/index.ts` `README.md`
- Контракты: —
- Связанные ADR: ADR-0002, ADR-0003

## Назначение

Сборка, скрипты, CI, деплой, точка входа пакета и README. Воркерам закрыты машиной (`verify:protected-paths`)
`tsconfig.json`, `eslint.config.js`, `vitest.config.ts`, `playwright.config.ts`, `.dependency-cruiser.cjs`,
`.longhaul/`, `.github/` — правит лид. `vite.config.ts`, `src/index.ts`, `README.md` закрыты только чужой машине
(INV-1): задача naezo может добавить в `src/index.ts` экспорт своей фабрики (так `createCore`, l9z.13).
`package.json` — общий файл: npm-скрипты добавляют задачи обеих машин, зависимости — только через ADR (INV-3).

## Публичный API

- `src/index.ts` — точка входа npm-пакета: `export *` из `src/contracts/index.ts` и `createCore`. JSON-сцены
  (`src/contracts/fixtures`) и `drawScene` (debug) в пакет не входят. `exports`, типы и README — N13 (0et.6):
  `README.md` есть, пакет собирается `npm run build:lib` (`vite.lib.config.ts` и `tsconfig.lib.json`).
- Два входа пакета (ADR-0015): `"."` = `src/index.ts` (Core и контракт, без Rive и DOM) и `"./web"` = `src/web.ts`:
  `mount(canvas, { kit, wasmUrl, rive, width, height, ghosts, customComponents, onAction, mirror, signal })` →
  `Mounted` (`stream`, `feed`, `end`, `reset`, `applyPatch`, `setKit`, `core`, `host`, `destroy`) и веб-компонент
  `<openui-rive kit src wasm-url>`, регистрируется при импорте (`sideEffects: ["./dist-lib/web.js"]`). Rive —
  необязательный peer; `rive.wasm` по умолчанию с unpkg (`RIVE_VERSION` = версия devDependency, сверяет тест),
  `wasmUrl` его заменяет. Кит по умолчанию (editorial) лежит base64 в ленивом чанке `kit-default` (`src/kit-default.ts`,
  `?inline`; `assetsInclude` в `vite.lib.config.ts`): путь `new URL(..., import.meta.url)` ломается при пре-бандлинге.
  Тест `tests/core/package.test.ts` следит, что `index.js` не тянет Rive и web.
- npm-скрипты: `dev`, `build`, `build:lib`, `preview`, `lint`, `arch`, `test`, `e2e`, `conformance`, `bench`,
  `kit-lint`, `kitgen` (ADR-0012), `record`, `gen-spec`.

## Зависит от

Все модули (склейка).

## Заметки для воркера

- Корень Vite — корень репо; страницы — `index.html` и `playground/**/*.html` (ADR-0003).
- e2e поднимает dev-сервер на своём порту для каждой worktree — не задавай порт руками.
- Бенчи — обычные vitest-тесты с `bench` в имени файла; строгий порог только при `process.env.BENCH`.

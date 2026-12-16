# Модуль root

- Владелец: naezo (см. OWNERS)
- Пути: `tsconfig.json` `eslint.config.js` `vite.config.ts` `vitest.config.ts` `playwright.config.ts`
  `.longhaul/verify.toml` `.github/` `src/index.ts` `README.md`
- Контракты: —
- Связанные ADR: ADR-0002, ADR-0003

## Назначение

Сборка, скрипты, CI, деплой, точка входа пакета и README. Конфиги из списка воркерам закрыты — правит лид.

## Публичный API

- `src/index.ts` — точка входа npm-пакета: реэкспорт `src/contracts` и фабрик модулей.
- npm-скрипты: `dev`, `build`, `build:lib`, `preview`, `lint`, `arch`, `test`, `e2e`, `conformance`, `bench`,
  `kit-lint`, `record`, `gen-spec`.

## Зависит от

Все модули (склейка).

## Заметки для воркера

- Корень Vite — корень репо; страницы — `index.html` и `playground/**/*.html` (ADR-0003).
- e2e поднимает dev-сервер на своём порту для каждой worktree — не задавай порт руками.
- Бенчи — обычные vitest-тесты с `bench` в имени файла; строгий порог только при `process.env.BENCH`.

# ADR-0003: Раскладка репо и сборка Vite

- Статус: accepted
- Дата: 2026-12-16
- Машина/автор: naezo
- Задача: openui_rive-ejy.1 (N1)

## Контекст

ТЗ §5 задаёт `src/contract.ts`, `src/core/`, `src/web/`, `conformance/`; профиль ts Longhaul — `src/contracts/`,
`src/modules/<m>/`, тесты в `src/**` и `tests/**`, границы через dependency-cruiser (CONFLICTS R-7). Нужны
dev-сервер, статическая сборка песочницы и сборка npm-пакета (SPEC §3.3, K8). `verify` считает чужим любой путь
под путём соседа, поэтому naezo не может создавать файлы в `playground/`.

## Варианты

1. Раскладка ТЗ, переписать правила depcruise, vitest и защищённые пути профиля.
2. Механика профиля с модулями ТЗ; корень Vite — `playground/`.
3. Механика профиля с модулями ТЗ; корень Vite — корень репо, `index.html` в корне — общий файл.

## Решение

Вариант 3.

- Модули и пути — `OWNERS` и таблица SPEC §3.4: `src/contracts/`, `src/modules/{core,debug,web,llm}/`,
  `tests/{core,conformance,web,llm}/`, `spec/`, `playground/`, `kits/`, `native/`. Модуль импортирует другой
  только через `src/contracts` (INV-6); `src/index.ts`, `playground/`, `native/` и тесты склеивают модули.
- Сборка — `vite` (devDependency). Корень Vite — корень репо. `index.html` в корне — оболочка песочницы, общий
  файл: код песочницы подключает unwinned (`<script type="module" src="/playground/main.ts">`). Любой
  `playground/**/*.html` — отдельная страница (пробы, галерея), в сборку попадает сам. `base: './'` — статика
  работает под любым префиксом (GitHub Pages).
- npm-скрипты: `dev` (vite), `build` (`tsc --noEmit && vite build` → `dist/`), `build:lib`
  (`vite build -c vite.lib.config.ts && tsc -p tsconfig.lib.json` → `dist-lib/`, entry `src/index.ts`, типы и `exports` — N13), `preview`,
  `conformance` (`REPORT=1 vitest run tests/conformance`, пишет `tests/conformance/report.json`), `bench` (`BENCH=1 vitest run bench`: файлы `*bench*.test.ts`,
  строгие пороги только при `BENCH=1`, R-18), `kit-lint` (`node kits/kit-lint.ts`) и `record` (`node src/modules/llm/record.ts`)
  — Node 24 исполняет TS сам, в таких скриптах импорты с `.ts` и только стираемый синтаксис; `gen-spec`
  (`bash spec/gen-spec.sh`). В `scripts/` их не кладём: `verify` закрывает каталог веткам воркеров (A-6).
- `scripts/verify`: шаг `build` = `npm run build`; шаг `kits` = `npm run kit-lint`, когда есть `kits/*.riv`.
- Playwright: `webServer` поднимает `npm run dev` на порту, вычисленном из пути worktree (параллельные verify
  не делят сервер); Chromium с флагами SwiftShader для WebGL2 в headless.
- Деплой: `.github/workflows/deploy.yml` — GitHub Pages из `dist/` на пуш в `main`; пока репо приватный,
  шаг пропускается (R-4).

## Последствия

- Инварианты: новых нет (INV-6…INV-9 уже проверяют границы).
- Зависимости: `vite ADR-0003`.
- Затронутые модули: все. `tsconfig.json` включает `playground/` и `scripts/`; типы `vite/client`,
  `resolveJsonModule`, `allowImportingTsExtensions`.
- unwinned: страницы песочницы — `index.html` (корень) и `playground/**/*.html`; ассеты (`.riv`, `.jsonl`)
  подключать через `import ...?url` или `new URL(..., import.meta.url)`, иначе они не попадут в `dist/`.

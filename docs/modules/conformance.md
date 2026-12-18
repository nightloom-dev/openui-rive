# Модуль conformance

- Владелец: naezo (см. OWNERS)
- Пути: `tests/conformance/`
- Контракты: `src/contracts` (`Core`, для L2), внутренний API core `runtime/` (L1),
  `docs/architecture/contracts/lang-core.md`
- Связанные ADR: ADR-0003

## Назначение

Проверка соответствия спеке OpenUI Lang 1.0: L1 (программа → каноническая JSON), L2 (взаимодействия через
`core.dispatch`), тест фокуса, отчёт `N/N` по областям (SPEC §2.4, §8).

## Публичный API

`npm run conformance`; отчёт `tests/conformance/report.json` (читает песочница unwinned).

## Зависит от

core (тесты склеивают модули, ADR-0003). L1 (`runner.test.ts`, `canonical.ts`) идёт не через `Core`, а через
`createRuntime`/`makeLibrary`/`LibrarySpec` из `src/modules/core/runtime` плюс `lang-core` напрямую (`evaluate`,
`jsonToOpenUI`, `mergeStatements`, `validate`) — это «отладочный снимок для L1» из SPEC §4.1. L2 (`interactions.test.ts`) и `focus.test.ts` идут через настоящий `Core` (`createCore`, `dispatch`, `onHostAction`).
L2: `click`/`type` — `dispatch`, `tool` — ответ инструмента; `events` сверяются по `event` из `onHostAction` (перечисленные
ключи, отсутствующий formName равен null), `state` — по ключам `core.state()`, `toolCalls` — по журналу вызовов (подряд идущие
одинаковые — один). Отчёт: ключ `l2` в `report.json`; `report.ts` сливает L1 и L2 под блокировкой.

Исход кейса красит прогон по таблице `RED`/`isRed` (`discover.ts`, общая для L1 и L2: `fail` и `fixed` красные, `pass` и
`known` нет; новый исход без решения роняет selfcheck). `report.json` пишет только `canWriteReport`: REPORT задан, фикстуры
свои, `structureProblems` пуст, прогон полный; падения кейсов отчёт не блокируют, они попадают в `failed`. Структура L2 включает `structureProblems`. Известный сбой (`KNOWN_FAILURES`) зелёный и в посимвольном стриме (`bugOf`). `writeReport` ждёт блокировку не дольше ≈20 с и бросает исключение. Сверх эталона
(итог L1 не меняют) `runner.test.ts` гоняет посимвольный стрим всех `input.oui` против `expected.json` и проверяет, что
`componentId` уже выданных узлов не меняют `typeName` между префиксами (`idChanges`); расхождения — `STREAM_KNOWN`.

Фикстуры `tests/conformance/fixtures/1.0/` — копия `thesysdev/openui` на зафиксированном коммите
(`tests/conformance/fixtures/SOURCE.md`, R-8).

## Заметки для воркера

Фикстуры не правим. `message`/`hint` ошибок не сравниваются; `errors` — мультимножество, `unresolved`/`orphans` —
множества.

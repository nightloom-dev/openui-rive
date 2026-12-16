# Модуль conformance

- Владелец: naezo (см. OWNERS)
- Пути: `tests/conformance/`
- Контракты: `src/contracts` (`Core`), `docs/architecture/contracts/lang-core.md`
- Связанные ADR: ADR-0003

## Назначение

Проверка соответствия спеке OpenUI Lang 1.0: L1 (программа → каноническая JSON), L2 (взаимодействия через
`core.dispatch`), тест фокуса, отчёт `N/N` по областям (SPEC §2.4, §8).

## Публичный API

`npm run conformance`; отчёт `tests/conformance/report.json` (читает песочница unwinned).

## Зависит от

core (тесты склеивают модули); фикстуры `tests/conformance/fixtures/1.0/` — копия `thesysdev/openui` на
зафиксированном коммите (`tests/conformance/fixtures/SOURCE.md`, R-8).

## Заметки для воркера

Фикстуры не правим. `message`/`hint` ошибок не сравниваются; `errors` — мультимножество, `unresolved`/`orphans` —
множества.

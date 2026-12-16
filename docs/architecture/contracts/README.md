# Контракты между модулями

API и типы на стыках модулей (OpenAPI, `.d.ts`, Rust traits). Фиксируются в M0.
Изменение контракта = ADR + задачи владельцам всех затронутых модулей; ADR принимают оба лида.
До готовности чужого модуля работаем против мока контракта.

- [llm](llm.md): provider, replay format `{t, chunk}`, system prompt, CORS/BYOK, latency.

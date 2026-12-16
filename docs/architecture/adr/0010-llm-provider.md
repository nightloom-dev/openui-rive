# ADR-0010: LLM provider for recording and live mode

- Status: accepted
- Date: 2026-12-16
- Machine/author: unwinned
- Task: openui_rive-ejy.5 (U3)

## Context

Replays are recorded on machine `unwinned` with a provider key from `.env`; live mode is BYOK with the key kept in tab
memory and the request sent from the browser (SPEC §7.1, R-19). Default model from the TZ: `claude-sonnet-5-5`.

## Options

1. Plain `fetch` with hand-written SSE parsing — no dependency, but streaming events, retries and errors are ours.
2. `@anthropic-ai/sdk` — official SDK, streaming helpers, works in Node and in the browser
   (`dangerouslyAllowBrowser` for BYOK).
3. OpenUI Gateway (OpenAI-compatible) — free tier, but a second client and a second key.

## Decision

Option 2 behind one small provider interface in `src/modules/llm/`, so another provider can be added without touching
callers. The actual model id and browser access (CORS) are checked by AC-0.7 and written to
`docs/architecture/contracts/llm.md`.

## Consequences

- The key is never logged, committed or stored outside tab memory in live mode.
- Without a key the playground runs on replays only.

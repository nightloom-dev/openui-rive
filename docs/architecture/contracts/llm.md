# Contract: llm (provider, recording, replay)

Owner: module `llm` (`src/modules/llm/`). Consumers: playground (probe page, replay), e2e (fixture streams).

## Model

- Default id: `claude-sonnet-5-5` (`DEFAULT_MODEL` in `provider.ts`). Override: `--model <id>` or `LLM_MODEL`.
- Provider surface (ADR-0010): `stream({ model, system?, prompt, maxTokens? }) -> AsyncIterable<string>` of text deltas.
- Scenarios use `maxTokens: 16000`; the default is 4096.

## Replay format

`playground/streams/<name>.jsonl`, one JSON object per line: `{"t": <ms since the request started>, "chunk": "<text delta>"}`.
`t` is non-decreasing; concatenating `chunk` gives the full program. Replays run without a key (unit tests, e2e `page.route`).

## System prompt

`systemPrompt()` in `scenarios.ts` = `generateSystemPrompt` (`@openuidev/lang-core`) over the committed `spec/openui-library.json`,
options `{ preamble, bindings: true, editMode: true }`. Static: the same for every scenario and for `--probe`.
The user message is the scenario prompt; patch scenarios send the base program plus the request (`userPrompt`).

## Recording

`npm run record -- --probe | --all | --scenario <name>` needs `ANTHROPIC_API_KEY` (environment or repo-root `.env`; never logged).
`--probe` writes `playground/streams/probe.jsonl` using the system prompt and a short OpenUI Lang request. `--all` writes the 8 scenarios.
`tests/llm/scenarios.test.ts` parses every recorded stream with the Core parser and `spec.json`.

## Browser access (CORS) and BYOK

Checked from a page on `http://localhost:5555`: `POST https://api.anthropic.com/v1/messages` with the header
`anthropic-dangerous-direct-browser-access: true` returns 200 and streams (64 max_tokens: first chunk 1081 ms, total 1301 ms).
Preflight answers `access-control-allow-origin: *` and allows `content-type`, `x-api-key`, `anthropic-version`,
`anthropic-dangerous-direct-browser-access`.

From the browser the SDK (1.21.0) sends the key as `Authorization: Bearer <key>` plus `anthropic-version` and
`x-stainless-*` headers; a key-less preflight with exactly those header names is allowed (checked 2026-12-19).

Live mode in the sandbox (AC-21): `playground/live.ts` calls `anthropicProvider(key, { browser: true })` with
`buildSystemPrompt(spec)` from `prompt.ts` (the same prompt the recorder sends) and the user's request, `maxTokens: 16000`;
the text deltas go to Core as replay chunks do. The module and the SDK load on the first live request. The key is read
from the page's key field when Send is pressed and is held nowhere else. `e2e/ac-21.spec.ts` replaces the provider with
`page.route` and the `probe.jsonl` stream; a real request with a real key is a manual check.

Warning: a key in the browser is acceptable only as BYOK, the user's own key typed by the user, kept in memory only
(not in localStorage, sessionStorage, cookies or URL; AC-21). Never ship a project key in client code.

## Latency and speed (8 live recordings, `claude-sonnet-5-5`, full system prompt)

TTFT = `t` of the first chunk. Speed = characters / (last `t` - first `t`), so it excludes the wait for the first chunk.
Tokens/s is an estimate: characters / 4.

| scenario | chunks | TTFT ms | total ms | chars | chars/s | ~tokens/s (est.) |
|---|---|---|---|---|---|---|
| charts-heavy | 170 | 1018 | 7073 | 2083 | 344 | 86 |
| q4-revenue-weekly | 49 | 7504 | 9209 | 672 | 394 | 99 |
| q4-revenue | 202 | 12871 | 20040 | 2825 | 394 | 99 |
| settings | 157 | 7995 | 13568 | 2614 | 469 | 117 |
| signup | 97 | 2787 | 6195 | 1614 | 474 | 118 |
| support-dashboard | 169 | 6312 | 12278 | 2582 | 433 | 108 |
| table | 145 | 4426 | 9538 | 1713 | 335 | 84 |
| trip-plan | 354 | 888 | 13426 | 4011 | 320 | 80 |
| **median** | | **5369** | **10908** | | **394** | **~99** |

TTFT varies from about 0.9 s to 12.9 s (the short 64-token browser check had 1.1 s), so the UI must show progress before the first chunk.
Streaming itself is steady at roughly 80-120 tokens/s, which makes a full screen take 7-20 s.

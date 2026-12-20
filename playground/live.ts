// Live mode (BYOK): requests go directly from this page to the provider. The API key is passed as an argument
// and is never persisted in storage or the URL. Without a key, builds with `VITE_LLM_PROXY` send requests to
// the shared-key proxy (`proxy/`), which holds the project key. Loaded lazily on the first live request.
import openuiLibrary from '../spec/openui-library.json';
import type { LibrarySpec } from '../src/contracts';
import { buildSystemPrompt, patchPrompt } from '../src/modules/llm/prompt';
import { anthropicProvider, DEFAULT_MODEL } from '../src/modules/llm/provider';

/** The model's output ceiling (the provider's 400 names it): a live answer is never cut short. A higher max_tokens
 * costs nothing in rate limits (Anthropic's rate-limit docs). */
const MAX_TOKENS = 128_000;

/** `base`: the program on screen when the request patches it; the answer is then only its changed statements.
 * `proxy`: the SDK wants some credential, so it gets a placeholder; the proxy drops it and sends its own key. */
export const liveStream = (via: { key: string } | { proxy: string }, prompt: string, library: LibrarySpec = openuiLibrary as LibrarySpec, base?: string): AsyncIterable<string> =>
  ('key' in via ? anthropicProvider(via.key, { browser: true }) : anthropicProvider('shared', { browser: true, baseURL: via.proxy }))
    .stream({ model: DEFAULT_MODEL, system: buildSystemPrompt(library), prompt: base === undefined ? prompt : patchPrompt(base, prompt), maxTokens: MAX_TOKENS });

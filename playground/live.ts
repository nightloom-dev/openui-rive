// Live mode (SPEC §7.1, AC-21): BYOK. The request goes from this page straight to the provider. The key is an
// argument here and is kept nowhere: not in storage, not in the URL. Loaded on the first live request.
import openuiLibrary from '../spec/openui-library.json';
import type { LibrarySpec } from '../src/contracts';
import { buildSystemPrompt, patchPrompt } from '../src/modules/llm/prompt';
import { anthropicProvider, DEFAULT_MODEL } from '../src/modules/llm/provider';

/** `base`: the program on screen when the request patches it; the answer is then only its changed statements. */
export const liveStream = (key: string, prompt: string, library: LibrarySpec = openuiLibrary as LibrarySpec, base?: string): AsyncIterable<string> =>
  anthropicProvider(key, { browser: true })
    .stream({ model: DEFAULT_MODEL, system: buildSystemPrompt(library), prompt: base === undefined ? prompt : patchPrompt(base, prompt), maxTokens: 16000 });

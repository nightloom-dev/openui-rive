// Live mode (SPEC §7.1, AC-21): BYOK. The request goes from this page straight to the provider. The key is an
// argument here and is kept nowhere: not in storage, not in the URL. Loaded on the first live request.
import type { LibrarySpec } from '@openuidev/lang-core';
import library from '../spec/openui-library.json';
import { buildSystemPrompt } from '../src/modules/llm/prompt';
import { anthropicProvider, DEFAULT_MODEL } from '../src/modules/llm/provider';

export const liveStream = (key: string, prompt: string): AsyncIterable<string> =>
  anthropicProvider(key, { browser: true })
    .stream({ model: DEFAULT_MODEL, system: buildSystemPrompt(library as unknown as LibrarySpec), prompt, maxTokens: 16000 });

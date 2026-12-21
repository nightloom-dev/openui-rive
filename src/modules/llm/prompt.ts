// The static system prompt (SPEC 7.1) and a patch's user message, without Node APIs: the recorder reads the library spec
// from disk (scenarios.ts), the sandbox imports it (playground/live.ts).
import { generateSystemPrompt } from '@openuidev/lang-core';
import type { LibrarySpec } from '../../contracts';

const PREAMBLE = 'You build compact, readable interfaces. Reply with OpenUI Lang only: no prose, no code fences.';

export const buildSystemPrompt = (library: LibrarySpec): string =>
  generateSystemPrompt({ library, promptOptions: { preamble: PREAMBLE, bindings: true, editMode: true } });

/** A patch request (SPEC 5.6): the program to edit and what to change; the model answers with the changed statements. */
export const patchPrompt = (base: string, request: string): string =>
  `Current program:\n\n${base}\n\nRequest: ${request}\n\nReply with only the changed statements.`;

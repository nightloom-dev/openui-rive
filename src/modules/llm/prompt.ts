// The static system prompt (SPEC 7.1) without Node APIs: the recorder reads the library spec from disk
// (scenarios.ts), the sandbox imports it (playground/live.ts).
import { generateSystemPrompt } from '@openuidev/lang-core';
import type { LibrarySpec } from '../../contracts';

const PREAMBLE = 'You build compact, readable interfaces. Reply with OpenUI Lang only: no prose, no code fences.';

export const buildSystemPrompt = (library: LibrarySpec): string =>
  generateSystemPrompt({ library, promptOptions: { preamble: PREAMBLE, bindings: true, editMode: true } });

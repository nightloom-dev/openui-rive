// Package entry point: wires modules together. Modules only import each other through src/contracts.
export * from './contracts/index.js';
export { createCore } from './modules/core/index.js';
export { parseMessage, serializeMessage, contextOfState, stateOfContext } from './modules/core/protocol.js';
export type { OpenUiMessage, ParseResult } from './modules/core/protocol.js';

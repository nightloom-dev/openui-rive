// Точка входа пакета: склейка модулей (SPEC §3.4). Модули друг друга импортируют только через src/contracts.
export * from './contracts/index.js';
export { createCore } from './modules/core/index.js';

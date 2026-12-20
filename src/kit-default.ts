// Built-in kit: the Blueprint riv and its metrics inline, in a chunk of their own (loaded only for `kit: 'blueprint'`).
// A path to a file next to the bundle (`new URL(…, import.meta.url)`) breaks in dependency pre-bundling and in
// bundlers that do not follow it; bytes inside the chunk work everywhere.
import riv from '../kits/blueprint.riv?inline';
import metrics from '../kits/blueprint.metrics.json';
import type { KitMetrics } from './modules/web';

export const defaultKit = async (): Promise<{ riv: Uint8Array; metrics: KitMetrics }> => ({
  riv: Uint8Array.from(atob(riv.slice(riv.indexOf(',') + 1)), (c) => c.charCodeAt(0)), // no fetch: a CSP without `connect-src data:` is fine
  metrics: metrics as unknown as KitMetrics,
});

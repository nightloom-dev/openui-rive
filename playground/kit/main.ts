// Kit loader test harness for e2e: window.kitPage loads kits from URLs and exposes loadKit's result as plain data.
import { loadKit, type KitMetrics } from '../../src/modules/web';
import type { Primitive } from '../../src/contracts';
import { getRive } from '../probe/rive.ts';
import buttonUrl from '../probe/gen/button.riv?url';
import buttonMetrics from '../probe/gen/button.metrics.json';

const bytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

async function main() {
  const rive = await getRive();
  const base = { riv: await bytes(buttonUrl), metrics: buttonMetrics as KitMetrics };
  const load = async (activeUrl?: string) => loadKit(rive, base, activeUrl ? { riv: await bytes(activeUrl) } : undefined);
  const names = (f: { artboardCount(): number; artboardByIndex(i: number): { name: string; delete(): void } }) =>
    Array.from({ length: f.artboardCount() }, (_, i) => { const a = f.artboardByIndex(i); const n = a.name; a.delete(); return n; });
  return { load, names, buttonUrl, resolveInfo: (k: Awaited<ReturnType<typeof load>>, p: Primitive) => {
    const r = k.resolve(p);
    return r && { source: r.source, artboard: r.artboard, isActive: r.file === k.files.active, isBase: r.file === k.files.base };
  } };
}

declare global {
  interface Window { kitPage: ReturnType<typeof main> }
}
window.kitPage = main();

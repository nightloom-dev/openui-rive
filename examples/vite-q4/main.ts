// Minimal consumer of the npm package: stream a recorded Q4 reply into `mount` from `openui-rive/web`; the real Rive
// runtime draws it with the built-in kit. The wasm comes from the bundler (`?url`), not from the CDN.
import { mount, type Mounted } from 'openui-rive/web';
import wasmUrl from '@rive-app/webgl2-advanced/rive.wasm?url';
import q4 from './q4-revenue.jsonl?raw';

declare global { interface Window { ui?: Mounted; done?: { nodes: number } } }

const chunks = q4.trim().split('\n').map((l) => (JSON.parse(l) as { t: number; chunk: string }).chunk);
const ui = await mount(document.getElementById('c') as HTMLCanvasElement, { kit: 'editorial', wasmUrl, width: 720 });
window.ui = ui;

await ui.stream((async function* () {
  for (const chunk of chunks) {
    yield chunk;
    await new Promise((r) => setTimeout(r, 5));
  }
})());
window.done = { nodes: ui.core.layout(720).nodes.length };

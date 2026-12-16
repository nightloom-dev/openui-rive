import * as probes from './probes.ts';

// E2E and manual probes drive this object (AC-0.4 .. AC-0.6). Each probe prints its result into the page too.
const w = window as unknown as { __probe: Record<string, (...a: never[]) => Promise<unknown>> };
w.__probe = probes as never;
document.getElementById('hud')!.textContent = 'probe: ready (window.__probe.live(300), s1(300), s2(300), s6, s3, s4, s5, s8List, describe, webgl2)';

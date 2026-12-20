// The kit swap's toast: how many KIT.md artboards the kit has, what the base kit lends, what the host never draws.
import { KIT_PRIMITIVES } from '../src/contracts';

// Icon is a kit artboard too (ADR-0016), only optional; Chart and Custom never come from a kit.
const DRAWN: readonly string[] = [...KIT_PRIMITIVES, 'Icon'];

export function swapNote(name: string, base: string, artboards: ReadonlySet<string>, ms: number): string {
  const missing = KIT_PRIMITIVES.filter((p) => !artboards.has(p));
  const skipped = [...artboards].filter((n) => !DRAWN.includes(n));
  return [`${name}: ${KIT_PRIMITIVES.length - missing.length}/${KIT_PRIMITIVES.length} KIT.md artboards`,
    missing.length ? `from ${base}: ${missing.join(', ')}` : '', skipped.length ? `skipped: ${skipped.join(', ')}` : '',
    `swap ${ms.toFixed(0)} ms`].filter(Boolean).join(' · ');
}

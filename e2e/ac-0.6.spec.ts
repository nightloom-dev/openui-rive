import { expect, test } from '@playwright/test';
import { openProbe, run } from './probe.ts';

// AC-0.6: S7 is manual (Rive plan, unwinned). S8: VM list from code now; path vertices from VM numbers need a .riv
// with a bound path (none public), so that part waits for P3.
test.describe('AC-0.6', () => {
  test('S8: a VM list is filled and emptied from code', async ({ page }) => {
    await openProbe(page);
    const r = await run<{ before: number; afterAdd: number; afterRemove: number; labels: string[] }>(page, 's8List');
    expect(r.before).toBe(0);
    expect(r.afterAdd).toBe(4);
    expect(r.labels).toEqual(['alpha', 'beta', 'gamma', 'delta']);
    expect(r.afterRemove).toBe(3);
  });

  test.fixme('S8: path with 12 vertices, Y from VM numbers', async () => {
    // Needs a .riv whose path vertices are bound to VM numbers (P3, not blocking).
  });
});

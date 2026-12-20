import { test } from '@playwright/test';

// M4 (epic openui_rive-b49): one fixme per scenario of docs/spec/ACCEPTANCE.md AC-28…AC-37.
// The lead fills them in and drops test.fixme in the branch that closes M4.
test.describe('M4', () => {
  test.fixme('AC-28: no ghosts by default, ?ghosts=1 shows them', async () => {});
  test.fixme('AC-29: patch "Show it as a line" morphs the same Chart node from bars to a line', async () => {});
  test.fixme('AC-30: kit switch and 3-up keep $state, text and focus', async () => {});
  test.fixme('AC-31: Gauge.riv from the shelf streams into a Card and drives Stat through $state', async () => {});
  test.fixme('AC-32: Watch .riv swaps the kit without losing text or $state', async () => {});
  test.fixme('AC-33: X-Ray shows rects, keys, code-to-node link and Remounts: 0', async () => {});
  test.fixme('AC-34: Stream VM phase, patched flash, pacing and reduced motion', async () => {});
  test.fixme('AC-35: fuzz counter is in the report', async () => {});
  test.fixme('AC-36: form errors, icons, Markdown, chart legend, Input selection', async () => {});
  test.fixme('AC-37: README proof table and the report agree', async () => {});
});

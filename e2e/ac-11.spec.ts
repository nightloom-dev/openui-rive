import { expect, test } from '@playwright/test';

// AC-11: the Q4 replay (playground/replays.ts `stream-ghosts`) through the real Core into the web host
// (playground/host/), streamed 5 characters at a time; every primitive is drawn as the kitgen `Button`.
// Only keys new to a scene create instances: kept keys are never re-mounted. Hot-swap comes with the kit loader.

test('AC-11 Q4 replay to the end: instances are created only for keys new to the scene', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/playground/host/index.html');
  const steps = await page.evaluate(async () => {
    const p = await window.hostPage;
    const core = p.createCore();
    const source = p.replays.find((r) => r.name === 'stream-ghosts')!.chunks.map((c) => c.text).join('');
    let prev = new Set<string>();
    const out: { nodes: number; fresh: number; instances: number; created: number }[] = [];
    const step = () => {
      const scene = core.layout(720);
      const before = p.host.stats().created;
      p.host.setScene({ ...scene, nodes: scene.nodes.map((n) => ({ ...n, primitive: 'Button' as const })) });
      p.host.frame(1 / 60);
      const keys = new Set(scene.nodes.map((n) => n.key));
      out.push({ nodes: keys.size, fresh: [...keys].filter((k) => !prev.has(k)).length, instances: p.host.stats().instances, created: p.host.stats().created - before });
      prev = keys;
    };
    for (let i = 0; i < source.length; i += 5) {
      core.push(source.slice(i, i + 5));
      step();
    }
    core.end();
    step();
    return out;
  });
  for (const s of steps) {
    expect(s.created).toBe(s.fresh);
    expect(s.instances).toBe(s.nodes);
  }
  const kept = steps.reduce((n, s) => n + s.nodes - s.fresh, 0);
  expect(kept).toBeGreaterThan(100); // most steps keep most of their nodes
  expect(steps.at(-1)!.nodes).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

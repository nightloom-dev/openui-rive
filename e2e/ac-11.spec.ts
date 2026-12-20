import { expect, test } from '@playwright/test';

// AC-11: the Q4 replays (playground/replays.ts) through the real Core into the web host (playground/host/): the
// hand-made `stream-ghosts` 5 characters at a time, the recorded LLM stream `q4-revenue` chunk by chunk; every primitive is drawn as the kitgen `Button`.
// Only keys new to a scene create instances: kept keys are never re-mounted. Hot-swap comes with the kit loader.

for (const [name, size] of [['stream-ghosts', 5], ['q4-revenue', 0]] as const) {
test(`AC-11 ${name} to the end: instances are created only for keys new to the scene`, async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/playground/host/index.html');
  await page.waitForFunction(() => 'hostPage' in window); // модуль страницы мог ещё не выполниться (или Vite перезагрузил её): иначе window.hostPage — undefined
  const steps = await page.evaluate(async ([name, size]) => {
    const p = await window.hostPage;
    const core = p.createCore({ ghosts: true }); // the replay is about ghosts
    const chunks = p.replays.find((r) => r.name === name)!.chunks.map((c) => c.text);
    const pieces = size ? (chunks.join('').match(new RegExp(`[^]{1,${size}}`, 'g')) ?? []) : chunks;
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
    for (const piece of pieces) {
      core.push(piece);
      step();
    }
    core.end();
    step();
    return out;
  }, [name, size] as const);
  for (const s of steps) {
    expect(s.created).toBe(s.fresh);
    expect(s.instances).toBe(s.nodes);
  }
  const kept = steps.reduce((n, s) => n + s.nodes - s.fresh, 0);
  expect(kept).toBeGreaterThan(100); // most steps keep most of their nodes
  expect(steps.length).toBeGreaterThan(20);
  expect(steps.at(-1)!.nodes).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});
}

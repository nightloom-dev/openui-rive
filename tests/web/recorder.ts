// A recording 2D context for the Canvas 2D layers (Chart, backdrop): what is filled and stroked, in which colour, where.
export type Call = { op: string; args: number[]; fill: string; stroke: string };

export function recorder() {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { fillStyle: '', strokeStyle: '' };
  const ctx = new Proxy(state, {
    get: (s, op: string) => (op in s ? s[op] : (...args: unknown[]) => {
      calls.push({ op, args: args.filter((a) => typeof a === 'number') as number[], fill: String(s.fillStyle), stroke: String(s.strokeStyle) });
      if (op.startsWith('create')) return { addColorStop() {}, toString: () => op }; // a gradient or pattern
    }),
    set: (s, k: string, v) => ((s[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

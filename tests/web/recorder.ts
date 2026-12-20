// A recording 2D context for the Canvas 2D layers (Chart, backdrop): what is filled and stroked, in which colour, where.
export type Call = { op: string; args: number[]; fill: string; stroke: string; text?: string };

export function recorder() {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { fillStyle: '', strokeStyle: '' };
  const ctx = new Proxy(state, {
    get: (s, op: string) => (op in s ? s[op] : (...args: unknown[]) => {
      calls.push({ op, args: args.filter((a) => typeof a === 'number') as number[], fill: String(s.fillStyle), stroke: String(s.strokeStyle),
        ...(typeof args[0] === 'string' && { text: args[0] }) });
      if (op.startsWith('create')) { // a gradient or pattern; its stops are calls too
        return { addColorStop: (at: number, c: string) => calls.push({ op: 'stop', args: [at], fill: c, stroke: '' }), toString: () => op };
      }
      if (op === 'measureText') return { width: 5 * String(args[0]).length }; // 5 px a character
    }),
    set: (s, k: string, v) => ((s[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

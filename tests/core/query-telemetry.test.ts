// loading/refetching props on nodes reading Query; mutationStatus on Button with @Run(Mutation).
import { describe, expect, it } from 'vitest';
import { createCore } from '../../src/index';

const settle = () => new Promise<void>((r) => setImmediate(r));
const PROGRAM = [
  '$s = "a"',
  'root = Stack([head, list, filter, Button("Save", Action([@Run(save)]))])',
  'filter = Input("s", "S", "text", null, $s)',
  'head = TextContent("Title")',
  'list = TextContent(tickets.title)',
  'tickets = Query("get", {s: $s}, {title: "x"})',
  'save = Mutation("save", {})',
  '',
].join('\n');

function setup(tools: Record<string, (a: Record<string, unknown>) => Promise<unknown>>) {
  const core = createCore({ ghosts: false, tools });
  core.reset(PROGRAM);
  const props = (key: string) => core.layout(360).nodes.find((n) => n.key === key)?.props ?? {};
  const frame = async () => { core.layout(360); await settle(); core.layout(360); };
  return { core, props, frame };
}

describe('Query/Mutation telemetry in node props', () => {
  it('loading is set only on nodes reading Query and becomes false after response', async () => {
    let done!: (v: unknown) => void;
    const { props, frame } = setup({ get: () => new Promise((r) => { done = r; }), save: async () => ({}) });
    await frame();
    expect(props('list/0')).toMatchObject({ loading: true, refetching: false });
    expect(props('head/0')).not.toHaveProperty('loading');
    done({ title: 'y' });
    await frame();
    expect(props('list/0')).toMatchObject({ loading: false, refetching: false });
  });
  it('refetching after argument change keeps previous result visible while re-fetching', async () => {
    const pending: ((v: unknown) => void)[] = [];
    const { core, props, frame } = setup({ get: () => new Promise((r) => pending.push(r)), save: async () => ({}) });
    await frame();
    pending[0]!({ title: 'y' });
    await frame();
    expect(props('list/0')).toMatchObject({ loading: false, refetching: false });
    const input = core.layout(360).nodes.find((n) => n.key.startsWith('filter'))!;
    core.dispatch({ type: 'input', key: input.key, value: 'b', caret: 1 });
    await frame();

    expect(props('list/0')).toMatchObject({ loading: true, refetching: true });
    pending[1]!({ title: 'z' });
    await frame();
    expect(props('list/0')).toMatchObject({ loading: false, refetching: false });
  });
  it('Button with Mutation transitions idle -> pending -> success / error', async () => {
    let done!: (v: unknown) => void, fail = false;
    const { core, props, frame } = setup({ get: async () => ({ title: 'y' }), save: () => new Promise((r, j) => { done = fail ? j : r; }) });
    await frame();
    const btn = core.layout(360).nodes.find((n) => n.primitive === 'Button')!;
    expect(btn.props.mutationStatus).toBe('idle');
    core.dispatch({ type: 'click', key: btn.key });
    await frame();
    expect(props(btn.key).mutationStatus).toBe('pending');
    done({ ok: 1 });
    await frame();
    expect(props(btn.key).mutationStatus).toBe('success');
    fail = true;
    core.dispatch({ type: 'click', key: btn.key });
    await frame();
    done(new Error('boom'));
    await frame();
    expect(props(btn.key).mutationStatus).toBe('error');
  });
  it('siblings and unknown components preceding a Query reader receive no telemetry props', async () => {
    const run = async (root: string) => {
      const core = createCore({ ghosts: false, tools: { get: () => new Promise(() => {}) } });
      core.reset(`${root}\ntickets = Query("get", {}, {title: "x"})\n`);
      await settle();
      core.layout(360);
      await settle();
      return core.layout(360).nodes;
    };
    const a = await run('root = Stack([tickets.n > 0 ? TextContent("a") : TextContent("b"), Button("B"), TextContent(tickets.title)])');
    expect(a.filter((n) => n.props.loading === true).map((n) => n.primitive)).toEqual(['Text']);
    expect(a.find((n) => n.primitive === 'Button')!.props).not.toHaveProperty('loading');
    const b = await run('root = Stack([Foo("x"), TextContent(tickets.title), TextContent("z")])');
    expect(b.filter((n) => n.props.loading === true).map((n) => n.key)).toEqual(['root.1/0']);
  });
  it('@Fn(...) call is not a component: does not shift numbering or hide inner Query reads', async () => {
    const run = async (root: string) => {
      const core = createCore({ ghosts: false, tools: { get: () => new Promise(() => {}) } });
      core.reset(`${root}\ntickets = Query("get", {}, {title: "x"})\n`);
      await settle();
      core.layout(360);
      await settle();
      return core.layout(360).nodes.filter((n) => n.props.loading === true).map((n) => n.key);
    };
    expect(await run('root = Stack([TextContent(@Nope("a")), TextContent(tickets.title), Button("B")])')).toEqual(['root.1/0']);
    expect(await run('root = Stack([TextContent("t", @Nope(tickets.title))])')).toEqual(['root.0/0']); // @Nope -> null in optional argument: node remains alive
  });
  it('without Query/Mutation, node props remain untouched', () => {
    const core = createCore({ ghosts: false });
    core.reset('root = Stack([Button("Go")])');
    for (const n of core.layout(360).nodes) expect(n.props).not.toHaveProperty('mutationStatus');
  });
});

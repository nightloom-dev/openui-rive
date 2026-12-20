import { afterEach, describe, expect, it, vi } from 'vitest';
import { anthropicProvider } from '../../src/modules/llm/provider';

// The provider's server-sent events for one answer; no key, no network: `fetch` is a stand-in.
type Ev = { type: string } & Record<string, unknown>;
const start: Ev = { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } };
const text = (t: string): Ev => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } });
const answer = (stop: string | null, ...tail: Ev[]): Ev[] => [
  start,
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  text('root = '), text('Stack([])'),
  { type: 'content_block_stop', index: 0 },
  ...(stop ? [{ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 2 } }] : []),
  ...tail,
];
const stop: Ev = { type: 'message_stop' };

/** Reads the stream to its end: the chunks it gave and the error it ended with, if any. */
async function run(events: Ev[], maxTokens?: number) {
  const body = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  const fetch = vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
  vi.stubGlobal('fetch', fetch);
  const chunks: string[] = [];
  let error: string | undefined;
  try {
    for await (const c of anthropicProvider('test-key').stream({ model: 'm', prompt: 'p', ...(maxTokens ? { maxTokens } : {}) })) chunks.push(c);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return { chunks, error, calls: fetch.mock.calls.length };
}

afterEach(() => vi.unstubAllGlobals());

describe('anthropicProvider.stream', () => {
  it('yields the text deltas of a whole answer and ends', async () => {
    expect(await run(answer('end_turn', stop))).toEqual({ chunks: ['root = ', 'Stack([])'], error: undefined, calls: 1 });
    expect((await run(answer('stop_sequence', stop))).error).toBeUndefined();
    // A later message_delta without a stop reason does not erase the one already given.
    expect((await run(answer('end_turn', { type: 'message_delta', delta: { stop_reason: null, stop_sequence: null }, usage: { output_tokens: 2 } }, stop))).error).toBeUndefined();
  });

  it('an answer cut at max_tokens: every chunk first, then an error that names the limit', async () => {
    expect(await run(answer('max_tokens', stop), 16000)).toEqual({ chunks: ['root = ', 'Stack([])'], error: 'the answer was cut at the limit of 16000 tokens', calls: 1 });
    expect((await run(answer('max_tokens', stop))).error).toBe('the answer was cut at the limit of 4096 tokens'); // the default
  });

  it('a stream that closes before message_stop is an error, with or without a stop reason', async () => {
    expect(await run(answer(null))).toEqual({ chunks: ['root = ', 'Stack([])'], error: 'the connection closed before the answer ended', calls: 1 });
    expect((await run(answer('end_turn'))).error).toBe('the connection closed before the answer ended');
  });

  it('baseURL (the shared-key proxy) gets the request instead of the provider', async () => {
    const body = answer('end_turn', stop).map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', fetch);
    const chunks: string[] = [];
    for await (const c of anthropicProvider('shared', { baseURL: 'https://proxy.example' }).stream({ model: 'm', prompt: 'p' })) chunks.push(c);
    expect(chunks).toEqual(['root = ', 'Stack([])']);
    expect(String(fetch.mock.calls[0]![0])).toBe('https://proxy.example/v1/messages');
  });

  it('any other stop reason is an error that names it', async () => {
    expect((await run(answer('refusal', stop))).error).toBe('the answer stopped early (refusal)');
    expect((await run([start, { type: 'message_delta', delta: { stop_reason: 'refusal', stop_sequence: null }, usage: { output_tokens: 0 } }, stop]))).toEqual({ chunks: [], error: 'the answer stopped early (refusal)', calls: 1 });
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { Limiter, type Env } from '../../proxy/worker';

// The Worker with its Durable Objects in memory and the provider replaced by a `fetch` stand-in: no network.
const PAGES = 'https://nightloom-dev.github.io';

function setup(vars: Partial<Env> = {}) {
  const objects = new Map<string, Limiter>();
  const LIMITER: Env['LIMITER'] = {
    idFromName: (name) => name,
    get: (id) => {
      const name = id as string;
      if (!objects.has(name)) {
        const data = new Map<string, unknown>();
        objects.set(name, new Limiter({ storage: { get: async <T>(k: string) => data.get(k) as T | undefined, put: async (k, v) => void data.set(k, v) } }));
      }
      return { fetch: (url, init) => objects.get(name)!.fetch(new Request(url, init)) };
    },
  };
  const env: Env = { ANTHROPIC_API_KEY: 'project-key', ALLOWED_ORIGINS: PAGES, MODEL: 'claude-opus-5-5', PER_IP_HOUR: '15', DAILY_CAP: '300', LIMITER, ...vars };
  const upstream = vi.fn(async () => new Response('event: message_stop\ndata: {}\n\n', { headers: { 'content-type': 'text/event-stream' } }));
  vi.stubGlobal('fetch', upstream);
  const send = (body: unknown = { model: 'other', max_tokens: 64000, stream: true, system: 'sys', messages: [{ role: 'user', content: 'hi' }] },
    { origin = PAGES, ip = '1.1.1.1', method = 'POST', path = '/v1/messages' } = {}) =>
    worker.fetch(new Request(`https://proxy.example${path}`, { method, headers: { origin, 'cf-connecting-ip': ip, authorization: 'Bearer visitor' }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }), env);
  return { send, upstream };
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('shared-key proxy', () => {
  it('serves the Pages origin only: preflight allowed there, any other origin refused', async () => {
    const { send, upstream } = setup();
    const pre = await send(undefined, { method: 'OPTIONS' });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe(PAGES);
    expect((await send(undefined, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await send(undefined, { origin: '' })).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('sends the project key, its model and the page\'s max_tokens; the visitor\'s auth and extra fields stay behind', async () => {
    const { send, upstream } = setup();
    const r = await send({ model: 'claude-other', max_tokens: 64000, stream: true, system: 'sys', tools: [{}], messages: [{ role: 'user', content: 'hi' }] });
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe(PAGES);
    expect(await r.text()).toContain('message_stop');
    const [url, init] = upstream.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers).toEqual({ 'content-type': 'application/json', 'x-api-key': 'project-key', 'anthropic-version': '2023-06-01' });
    expect(JSON.parse(init.body as string)).toEqual({ model: 'claude-opus-5-5', max_tokens: 64000, stream: true, system: 'sys', messages: [{ role: 'user', content: 'hi' }] });
    expect((await send({ messages: 'x' })).status).toBe(400);
    expect((await send({ messages: [{ role: 'user', content: 'x'.repeat(130_000) }] })).status).toBe(413);
  });

  it('PER_IP_HOUR requests an hour per address: the next is refused without reaching the provider, and an hour later it passes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(0);
    const { send, upstream } = setup();
    for (let i = 0; i < 15; i++) expect((await send()).status).toBe(200);
    const r = await send();
    expect(r.status).toBe(429);
    expect(r.headers.get('x-should-retry')).toBe('false'); // the page's SDK does not retry it
    expect(r.headers.get('retry-after')).toBe('3600');
    expect(((await r.json()) as { error: { message: string } }).error.message).toMatch(/15 requests an hour/);
    expect((await send(undefined, { ip: '2.2.2.2' })).status).toBe(200); // another address
    expect(upstream).toHaveBeenCalledTimes(16);
    vi.setSystemTime(3_600_001);
    expect((await send()).status).toBe(200);
  });

  it('DAILY_CAP for every address together', async () => {
    const { send } = setup({ DAILY_CAP: '3' });
    for (const ip of ['1', '2', '3']) expect((await send(undefined, { ip })).status).toBe(200);
    const r = await send(undefined, { ip: '4' });
    expect(r.status).toBe(429);
    expect(((await r.json()) as { error: { message: string } }).error.message).toMatch(/daily limit/);
  });
});

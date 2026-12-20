// Shared-key proxy (Cloudflare Worker) for the Studio on GitHub Pages: a visitor without a key of their own sends live
// requests here; the Worker adds the project key (secret ANTHROPIC_API_KEY) and passes the answer's stream through.
// The key never reaches the page. Spend guards: allowed origins only, one model, a body size cap,
// PER_IP_HOUR requests per address in any hour and DAILY_CAP for everyone in any 24 h, counted in a Durable Object
// (one per address, one for all: consistent, unlike KV). The Origin check keeps other sites' pages out; a script can
// fake the header, so the counters are the real limit. Deploy: proxy/wrangler.toml.

/** The parts of the Workers runtime this uses (no @cloudflare/workers-types in the repo). */
interface Storage { get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void> }
interface Namespace { idFromName(name: string): unknown; get(id: unknown): { fetch(url: string, init?: RequestInit): Promise<Response> } }

export interface Env {
  ANTHROPIC_API_KEY: string;
  ALLOWED_ORIGINS: string; // comma separated, exact (scheme and host)
  MODEL: string;
  PER_IP_HOUR: string;
  DAILY_CAP: string;
  LIMITER: Namespace;
}

const UPSTREAM = 'https://api.anthropic.com/v1/messages';
const MAX_BODY = 120_000; // characters: the system prompt is ~33 000, a patch adds the program on screen
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** One counter (a Durable Object): `POST ?limit=N&window=ms` counts a request when fewer than N fell in the last
 * window ms (204); otherwise 429 with `retry-after` in seconds, and the refused request is not counted. */
export class Limiter {
  constructor(private readonly state: { storage: Storage }) {}

  async fetch(req: Request): Promise<Response> {
    const q = new URL(req.url).searchParams, limit = Number(q.get('limit')), window = Number(q.get('window'));
    const now = Date.now();
    const hits = ((await this.state.storage.get<number[]>('hits')) ?? []).filter((t) => t > now - window);
    if (hits.length >= limit) return new Response(null, { status: 429, headers: { 'retry-after': String(Math.ceil((hits[0]! + window - now) / 1000)) } });
    hits.push(now);
    await this.state.storage.put('hits', hits);
    return new Response(null, { status: 204 });
  }
}

/** Seconds to wait when counter `name` is full, else undefined (the request is counted). */
async function hit(env: Env, name: string, limit: number, window: number): Promise<number | undefined> {
  const r = await env.LIMITER.get(env.LIMITER.idFromName(name)).fetch(`https://limiter/?limit=${limit}&window=${window}`, { method: 'POST' });
  return r.status === 429 ? Number(r.headers.get('retry-after')) : undefined;
}

const cors = (origin: string) => ({ 'access-control-allow-origin': origin, vary: 'origin' });

/** An error in the provider's shape, so the page's SDK shows its message; `x-should-retry: false` stops the SDK's retries. */
const fail = (status: number, type: string, message: string, headers: Record<string, string> = {}) =>
  Response.json({ type: 'error', error: { type, message } }, { status, headers: { 'x-should-retry': 'false', ...headers } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('origin') ?? '';
    if (!env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).includes(origin)) return fail(403, 'permission_error', 'this proxy serves the OpenUI Rive Studio only');
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors(origin), 'access-control-allow-methods': 'POST',
        'access-control-allow-headers': req.headers.get('access-control-request-headers') ?? 'content-type', 'access-control-max-age': '86400' } });
    }
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/v1/messages') return fail(404, 'not_found_error', 'only POST /v1/messages', cors(origin));
    const text = await req.text();
    if (text.length > MAX_BODY) return fail(413, 'request_too_large', `the request is over ${MAX_BODY} characters`, cors(origin));
    let body: { messages?: unknown; system?: unknown; max_tokens?: unknown; stream?: unknown };
    try { body = JSON.parse(text); } catch { return fail(400, 'invalid_request_error', 'the body is not JSON', cors(origin)); }
    if (!Array.isArray(body.messages)) return fail(400, 'invalid_request_error', 'messages: an array is required', cors(origin));

    const perIp = Number(env.PER_IP_HOUR), ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
    const ipWait = await hit(env, `ip:${ip}`, perIp, HOUR);
    if (ipWait !== undefined) {
      return fail(429, 'rate_limit_error', `the shared key takes ${perIp} requests an hour from one address: try again in ${Math.ceil(ipWait / 60)} min, or use your own key`, { ...cors(origin), 'retry-after': String(ipWait) });
    }
    const allWait = await hit(env, 'all', Number(env.DAILY_CAP), DAY);
    if (allWait !== undefined) {
      return fail(429, 'rate_limit_error', `the shared key's daily limit is used up: try again in ${Math.ceil(allWait / 3600)} h, or use your own key`, { ...cors(origin), 'retry-after': String(allWait) });
    }

    // max_tokens as the page asks: no cap here, an answer cut short is lost (the provider checks it against the model).
    const up = await fetch(UPSTREAM, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: env.MODEL, max_tokens: body.max_tokens, stream: body.stream === true,
        ...(typeof body.system === 'string' || Array.isArray(body.system) ? { system: body.system } : {}), messages: body.messages }),
    });
    return new Response(up.body, { status: up.status, headers: { 'content-type': up.headers.get('content-type') ?? 'application/json', ...cors(origin) } });
  },
};

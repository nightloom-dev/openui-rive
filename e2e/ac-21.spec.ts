import { readFileSync } from 'node:fs';
import { expect, test, type Request } from '@playwright/test';
import { openKey, pickReplay, useNewUi } from './sandbox';

// AC-21 Live BYOK: the user's key and request go from the page straight to the provider. The provider is replaced by
// `page.route` with the AC-0.7 fixture stream, so no key is needed and nothing leaves the machine.

const KEY = 'ac21-not-a-real-key-0123456789';
const PROMPT = 'A short Q4 revenue summary';
const PROVIDER = 'api.anthropic.com';

const chunks = readFileSync('playground/streams/probe.jsonl', 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { chunk: string }).chunk);

// The provider's server-sent events for one text answer, a delta per recorded chunk.
const sse = (events: { type: string }[]) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const body = sse([
  { type: 'message_start', message: { id: 'msg_ac21', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  ...chunks.map((text) => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })),
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: chunks.length } },
  { type: 'message_stop' },
] as { type: string }[]);

test('AC-21: live BYOK — the provider stream renders chunk by chunk; the key stays in the tab and goes only to the provider', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const requests: Request[] = []; // every request of the page
  page.on('request', (r) => requests.push(r));
  const calls: { path: string; key: string | undefined; post: Record<string, unknown> }[] = [];
  await page.route(`https://${PROVIDER}/**`, async (route) => {
    const req = route.request();
    // The SDK picks the header for the key (`Authorization: Bearer` today, `X-Api-Key` in older versions).
    const h = await req.allHeaders();
    calls.push({ path: new URL(req.url()).pathname, key: h['x-api-key'] ?? h.authorization?.replace(/^Bearer /, ''), post: req.postDataJSON() as Record<string, unknown> });
    await expect(page.getByTestId('duration')).toHaveText('waiting for the model…'); // the page says so until the first chunk
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body });
  });

  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await useNewUi(page);
  await page.getByTestId('prompt-input').fill(PROMPT);
  await openKey(page);
  await page.getByTestId('key-input').fill(`  ${KEY} `); // pasted with spaces around it
  await openKey(page, false);
  // Count the appends to the source column from the click on: one per chunk the page takes from the stream.
  await page.evaluate(() => {
    const w = window as Window & { appends?: number };
    w.appends = 0;
    document.querySelector<HTMLElement>('[data-testid="live-button"]')!.addEventListener('click', () => {
      new MutationObserver((rs) => { w.appends! += rs.filter((r) => r.addedNodes.length > 0).length; })
        .observe(document.querySelector('[data-testid="source"]')!, { childList: true });
    }, { capture: true });
  });
  await page.getByTestId('live-button').click();
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');

  // Rendered from the stream, chunk by chunk, into a scene.
  await expect(page.getByTestId('source')).toHaveText(chunks.join(''), { useInnerText: false });
  expect(await page.evaluate(() => (window as Window & { appends?: number }).appends)).toBe(chunks.length);
  await expect.poll(() => page.evaluate(() => window.sandbox.then((s) => s.core()!.layout(720).nodes.length))).toBeGreaterThan(3);
  await expect(page.getByTestId('toast')).toBeHidden();
  await expect(page.getByTestId('duration')).toHaveText('');

  // One request to the provider, with the key in its header and the user's request in its body.
  expect(calls).toHaveLength(1);
  expect(calls[0]!.path).toBe('/v1/messages');
  expect(calls[0]!.key).toBe(KEY);
  expect(calls[0]!.post).toMatchObject({ model: 'claude-opus-5-5', stream: true, messages: [{ role: 'user', content: PROMPT }] });
  expect(String(calls[0]!.post.system)).toContain('OpenUI Lang');
  // Requests go to the page's own origin and to the provider only; the key is in no URL and in nothing sent elsewhere.
  const seen = await Promise.all(requests.filter((r) => r.url().startsWith('http')).map(async (r) => ({
    host: new URL(r.url()).hostname, keyInUrl: r.url().includes(KEY),
    keyInHeaders: JSON.stringify(await r.allHeaders().catch(() => r.headers())).includes(KEY), keyInBody: (r.postData() ?? '').includes(KEY),
  })));
  expect([...new Set(seen.map((s) => s.host))].sort()).toEqual([PROVIDER, 'localhost']);
  expect(seen.filter((s) => s.keyInUrl)).toEqual([]);
  expect(seen.filter((s) => s.host !== PROVIDER && (s.keyInHeaders || s.keyInBody))).toEqual([]);
  expect(seen.filter((s) => s.host === PROVIDER && s.keyInHeaders)).toHaveLength(1);

  // Not in localStorage, sessionStorage, cookies or the URL.
  const stored = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href]));
  expect(await stored()).not.toContain(KEY);
  expect(JSON.stringify(await context.storageState())).not.toContain(KEY);

  // After a reload the key is gone.
  await page.reload();
  await page.evaluate(() => window.sandbox);
  await expect(page.getByTestId('key-input')).toHaveValue('');
  expect(await stored()).not.toContain(KEY);
  expect(JSON.stringify(await context.storageState())).not.toContain(KEY);
  expect(calls).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('AC-21: without a key or a request nothing is sent; a provider error and an empty, cut or broken answer are shown; the page stays usable', async ({ page }) => {
  let calls = 0;
  let answer: string | undefined; // the provider's 200 body; none yet: it answers 401
  await page.route(`https://${PROVIDER}/**`, async (route) => {
    calls++;
    if (answer !== undefined) return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: answer });
    await route.fulfill({
      status: 401, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }),
    });
  });
  await page.goto('/');
  await page.evaluate(() => window.sandbox);
  await useNewUi(page);
  await page.getByTestId('prompt-input').fill(PROMPT);
  await page.getByTestId('live-button').click(); // no key
  await expect(page.getByTestId('toast')).toContainText('enter a request and your API key');
  expect(calls).toBe(0);

  await openKey(page);
  await page.getByTestId('key-input').fill(KEY);
  await page.getByTestId('prompt-input').fill('  ');
  await page.getByTestId('key-input').press('Enter'); // no request
  await expect(page.getByTestId('toast')).toContainText('enter a request and your API key');
  expect(calls).toBe(0);

  await page.getByTestId('prompt-input').fill(PROMPT);
  await page.getByTestId('key-input').press('Enter'); // Enter in either field sends
  await openKey(page, false);
  await expect(page.getByTestId('toast')).toContainText('invalid x-api-key');
  await expect(page.getByTestId('toast')).not.toContainText(KEY);
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  expect(calls).toBe(1); // an authentication error is not retried

  answer = body.replace(/event: content_block_delta\n.*\n\n/g, '');
  await page.getByTestId('live-button').click();
  await expect(page.getByTestId('toast')).toContainText('the model returned nothing');
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  await expect(page.getByTestId('source')).toHaveText('');

  // An answer that is not whole: what arrived stays on the page, and the page says why it stops there.
  const cut = body.replace('"stop_reason":"end_turn"', '"stop_reason":"max_tokens"');
  expect(cut).not.toBe(body);
  const closed = body.slice(0, body.indexOf('event: message_delta')); // the connection drops after the text
  for (const [reply, why] of [[cut, 'the answer was cut at the limit of 16000 tokens'], [closed, 'the connection closed before the answer ended']] as const) {
    answer = reply;
    await page.getByTestId('live-button').click();
    await expect(page.getByTestId('toast')).toContainText(why);
    await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
    await expect(page.getByTestId('source')).toHaveText(chunks.join(''), { useInnerText: false });
    await expect(page.getByTestId('duration')).toHaveText('');
  }

  // Replays still play.
  await pickReplay(page, 'form');
  await page.getByTestId('play-button').click();
  await expect(page.getByTestId('source')).toHaveAttribute('data-ended', '1');
  await expect.poll(async () => Number(await page.getByTestId('node-count').textContent())).toBeGreaterThan(3);
});

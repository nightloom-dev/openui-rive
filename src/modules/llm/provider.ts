import Anthropic from '@anthropic-ai/sdk';

export const DEFAULT_MODEL = 'claude-opus-5-5';

/** Minimal provider surface: a prompt in, text chunks out. The iterable throws after the last chunk when
 * the answer is not whole: cut at `maxTokens`, refused, or the connection closed before the message ended. */
export interface LlmProvider {
  stream(opts: { model: string; system?: string; prompt: string; maxTokens?: number }): AsyncIterable<string>;
}

/** `browser`: BYOK from a page — the user's own key sent straight to the provider, never a project key.
 * `baseURL`: another endpoint speaking the provider's API, e.g. a shared-key proxy. */
export function anthropicProvider(apiKey: string, opts: { browser?: boolean; baseURL?: string } = {}): LlmProvider {
  const client = new Anthropic({ apiKey, baseURL: opts.baseURL, dangerouslyAllowBrowser: opts.browser === true });
  return {
    async *stream({ model, system, prompt, maxTokens = 4096 }) {
      const s = client.messages.stream({ model, max_tokens: maxTokens, ...(system ? { system } : {}), messages: [{ role: 'user', content: prompt }] });
      let stop: string | null = null;
      let ended = false;
      for await (const ev of s) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') yield ev.delta.text;
        else if (ev.type === 'message_delta') stop = ev.delta.stop_reason ?? stop;
        else if (ev.type === 'message_stop') ended = true;
      }
      if (!ended) throw new Error('the connection closed before the answer ended');
      if (stop === 'max_tokens') throw new Error(`the answer was cut at the limit of ${maxTokens} tokens`);
      if (stop !== 'end_turn' && stop !== 'stop_sequence') throw new Error(`the answer stopped early (${stop})`);
    },
  };
}

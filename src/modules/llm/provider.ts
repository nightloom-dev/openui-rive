import Anthropic from '@anthropic-ai/sdk';

export const DEFAULT_MODEL = 'claude-sonnet-5-5';

/** Smallest provider surface (ADR-0010): a prompt in, text chunks out. */
export interface LlmProvider {
  stream(opts: { model: string; system?: string; prompt: string; maxTokens?: number }): AsyncIterable<string>;
}

/** `browser`: BYOK from a page (ADR-0010), the user's own key sent straight to the provider; never a project key. */
export function anthropicProvider(apiKey: string, opts: { browser?: boolean } = {}): LlmProvider {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: opts.browser === true });
  return {
    async *stream({ model, system, prompt, maxTokens = 4096 }) {
      const s = client.messages.stream({ model, max_tokens: maxTokens, ...(system ? { system } : {}), messages: [{ role: 'user', content: prompt }] });
      for await (const ev of s) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') yield ev.delta.text;
      }
    },
  };
}

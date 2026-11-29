import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import type { ModalChatMessage } from '../serverTypes/serverTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

const DEFAULT_MODAL_MODEL = 'Qwen/Qwen3-0.6B';

function buildModalEndpoint(rawUrl: string): string {
  const baseUrl = validateRouterUrl(rawUrl, 'Modal URL').toString().replace(/\/+$/, '');
  if (baseUrl.endsWith('/chat/completions')) return baseUrl;
  if (baseUrl.endsWith('/v1')) return `${baseUrl}/chat/completions`;
  return `${baseUrl}/v1/chat/completions`;
}

export async function streamModalChat(params: {
  messages: ModalChatMessage[];
  maxNewTokens: number;
  signal: AbortSignal;
  onStatus: (detail: string, slot: number, totalKeys: number) => void;
  onDelta: (text: string) => void;
  onSlotCommitted: (slot: number, totalKeys: number, model: string) => void;
}): Promise<void> {
  const { attempts } = manageProviderPools({ mode: 'acquire', provider: 'modal' });
  if (attempts.length === 0) {
    throw new Error('No Modal entries configured. Add one in Settings > Server Env.');
  }

  const totalKeys = attempts.length;
  let lastError = 'All Modal entries failed.';

  for (let i = 0; i < attempts.length; i++) {
    if (params.signal.aborted) return;
    const attempt = attempts[i];
    const { entry } = attempt;
    const model = entry.model || DEFAULT_MODAL_MODEL;
    params.onStatus(
      i === 0
        ? `Calling Modal GPU (${entry.label}, slot ${attempt.slot} of ${totalKeys})...`
        : `Previous entry failed. Retrying Modal GPU (${entry.label}, slot ${attempt.slot} of ${totalKeys})...`,
      attempt.slot,
      totalKeys
    );

    const requestController = new AbortController();
    const onParentAbort = () => requestController.abort();
    params.signal.addEventListener('abort', onParentAbort, { once: true });
    const timeout = setTimeout(() => requestController.abort(), 90000);

    try {
      const response = await fetch(buildModalEndpoint(entry.url ?? ''), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${entry.apiKey}`,
        },
        signal: requestController.signal,
        body: JSON.stringify({
          model,
          stream: true,
          max_tokens: params.maxNewTokens,
          temperature: 0.2,
          messages: params.messages,
        }),
      });

      if (!response.ok) {
        lastError = `Modal "${entry.label}" returned HTTP ${response.status}.`;
        const retryable = [401, 403, 408, 429, 500, 502, 503, 504].includes(response.status);
        if (retryable && i + 1 < attempts.length) continue;
        throw new Error(lastError);
      }

      manageProviderPools({ mode: 'commit', provider: 'modal', usedIndex: attempt.index });
      params.onSlotCommitted(attempt.slot, totalKeys, model);

      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('application/json') || !response.body) {
        const json = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.message?.content ?? '';
        if (text) params.onDelta(text);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{
                delta?: { content?: string; reasoning_content?: string };
                message?: { content?: string };
              }>;
            };
            const choice = parsed.choices?.[0];
            const chunk = choice?.delta?.content ?? choice?.message?.content ?? '';
            if (chunk) params.onDelta(chunk);
          } catch {
            // Ignore partial SSE JSON fragments.
          }
        }
      }
      return;
    } catch (err) {
      if (params.signal.aborted) return;
      lastError = err instanceof Error ? err.message : `Modal "${entry.label}" request failed.`;
      if (i + 1 >= attempts.length) {
        throw new Error(`Modal request failed across ${totalKeys} entries: ${lastError}`);
      }
    } finally {
      clearTimeout(timeout);
      params.signal.removeEventListener('abort', onParentAbort);
    }
  }

  throw new Error(lastError);
}

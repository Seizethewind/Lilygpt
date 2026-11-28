import { manageModalKeyRing } from '../modalKeyRing/modalKeyRing.ts';
import type { ModalChatMessage, RuntimeSecrets } from '../serverTypes/serverTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

function buildModalEndpoint(rawUrl: string): string {
  const baseUrl = validateRouterUrl(rawUrl, 'MODAL_API_URL').toString().replace(/\/+$/, '');
  if (baseUrl.endsWith('/chat/completions')) return baseUrl;
  if (baseUrl.endsWith('/v1')) return `${baseUrl}/chat/completions`;
  return `${baseUrl}/v1/chat/completions`;
}

export async function streamModalChat(params: {
  messages: ModalChatMessage[];
  maxNewTokens: number;
  secrets: RuntimeSecrets;
  signal: AbortSignal;
  onStatus: (detail: string, slot: number, totalKeys: number) => void;
  onDelta: (text: string) => void;
  onSlotCommitted: (slot: number, totalKeys: number, model: string) => void;
}): Promise<void> {
  const rawUrl = params.secrets.modalApiUrl;
  if (!rawUrl) {
    throw new Error('Modal API URL is not configured. Add it in Settings > Secrets.');
  }

  const endpoint = buildModalEndpoint(rawUrl);
  const model = params.secrets.modalModel;
  const keyList = params.secrets.modalApiKeys;
  const { attempts } = manageModalKeyRing({ mode: 'acquire' }, keyList);
  if (attempts.length === 0) {
    throw new Error('No Modal API keys configured. Add at least one key in Settings > Secrets.');
  }

  const totalKeys = attempts.length;
  let lastError = 'All Modal API keys failed.';

  for (let i = 0; i < attempts.length; i++) {
    if (params.signal.aborted) return;
    const attempt = attempts[i];
    params.onStatus(
      i === 0
        ? `Calling Modal GPU (Key slot ${attempt.slot} of ${totalKeys})...`
        : `Previous slot failed. Retrying Modal GPU (Key slot ${attempt.slot} of ${totalKeys})...`,
      attempt.slot,
      totalKeys
    );

    const requestController = new AbortController();
    const onParentAbort = () => requestController.abort();
    params.signal.addEventListener('abort', onParentAbort, { once: true });
    const timeout = setTimeout(() => requestController.abort(), 90000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${attempt.key}`,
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
        lastError = `Key slot ${attempt.slot} returned HTTP ${response.status}.`;
        const retryable = [401, 403, 408, 429, 500, 502, 503, 504].includes(response.status);
        if (retryable && i + 1 < attempts.length) continue;
        throw new Error(lastError);
      }

      manageModalKeyRing({ mode: 'commit', usedIndex: attempt.index }, keyList);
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
      lastError = err instanceof Error ? err.message : `Key slot ${attempt.slot} request failed.`;
      if (i + 1 >= attempts.length) {
        throw new Error(`Modal request failed across ${totalKeys} key(s): ${lastError}`);
      }
    } finally {
      clearTimeout(timeout);
      params.signal.removeEventListener('abort', onParentAbort);
    }
  }

  throw new Error(lastError);
}

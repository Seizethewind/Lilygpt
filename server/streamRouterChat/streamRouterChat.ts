import type { Content } from '@google/genai';
import { buildRouterEndpoint } from '../buildRouterEndpoint/buildRouterEndpoint.ts';
import { executeWithGeminiKeyRing } from '../executeWithGeminiKeyRing/executeWithGeminiKeyRing.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import type { RouterChatMessage } from '../serverTypes/serverTypes.ts';

const DEFAULT_ROUTER_MODEL = 'gpt-4o-mini';
const GEMINI_FALLBACK_MODEL = 'gemini-4-hydrogen';

interface RouterChatParams {
  messages: RouterChatMessage[];
  maxNewTokens: number;
  signal: AbortSignal;
  onStatus: (detail: string, slot: number, totalKeys: number) => void;
  onDelta: (text: string) => void;
  onSlotCommitted: (slot: number, totalKeys: number, model: string) => void;
}

/** Tries every router key in round-robin order. Throws once all of them have failed. */
async function streamViaRouter(params: RouterChatParams): Promise<void> {
  const { attempts } = manageProviderPools({ mode: 'acquire', provider: 'router' });
  if (attempts.length === 0) {
    throw new Error('No Router entries configured. Add one in Settings > Server Env.');
  }

  const totalKeys = attempts.length;
  let lastError = 'All Router entries failed.';

  for (let i = 0; i < attempts.length; i++) {
    if (params.signal.aborted) return;
    const attempt = attempts[i];
    const { entry } = attempt;
    const model = entry.model || DEFAULT_ROUTER_MODEL;
    params.onStatus(
      i === 0
        ? `Calling Router (${entry.label}, slot ${attempt.slot} of ${totalKeys})...`
        : `Previous entry failed. Retrying Router (${entry.label}, slot ${attempt.slot} of ${totalKeys})...`,
      attempt.slot,
      totalKeys
    );

    const requestController = new AbortController();
    const onParentAbort = () => requestController.abort();
    params.signal.addEventListener('abort', onParentAbort, { once: true });
    const timeout = setTimeout(() => requestController.abort(), 90000);

    try {
      const response = await fetch(buildRouterEndpoint(entry.url ?? ''), {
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
        lastError = `Router "${entry.label}" returned HTTP ${response.status}.`;
        const retryable = [401, 403, 408, 429, 500, 502, 503, 504].includes(response.status);
        if (retryable && i + 1 < attempts.length) continue;
        throw new Error(lastError);
      }

      manageProviderPools({ mode: 'commit', provider: 'router', usedIndex: attempt.index });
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
      lastError = err instanceof Error ? err.message : `Router "${entry.label}" request failed.`;
      if (i + 1 >= attempts.length) {
        throw new Error(`Router request failed across ${totalKeys} entries: ${lastError}`);
      }
    } finally {
      clearTimeout(timeout);
      params.signal.removeEventListener('abort', onParentAbort);
    }
  }

  throw new Error(lastError);
}

async function streamViaGemini(params: RouterChatParams): Promise<void> {
  const system = params.messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const contents: Content[] = params.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  const stream = await executeWithGeminiKeyRing(
    (ai) =>
      ai.models.generateContentStream({
        model: GEMINI_FALLBACK_MODEL,
        contents,
        config: {
          ...(system ? { systemInstruction: system } : {}),
          abortSignal: params.signal,
        },
      }),
    params.signal
  );

  for await (const chunk of stream) {
    if (params.signal.aborted) return;
    if (chunk.text) params.onDelta(chunk.text);
  }
}

/**
 * Plain chat. The router answers first (every key is tried); Gemini is the final fallback and is
 * only used when no text has been streamed yet, so a reply is never duplicated or cut in half.
 */
export async function streamRouterChat(params: RouterChatParams): Promise<void> {
  let emitted = false;
  const tracked: RouterChatParams = {
    ...params,
    onDelta: (text) => {
      emitted = true;
      params.onDelta(text);
    },
  };

  const hasRouter = manageProviderPools({ mode: 'count', provider: 'router' }).count > 0;
  const hasGemini = manageProviderPools({ mode: 'count', provider: 'gemini' }).count > 0;

  let routerError: Error | null = null;
  if (hasRouter) {
    try {
      await streamViaRouter(tracked);
      return;
    } catch (err) {
      if (params.signal.aborted) return;
      if (emitted || !hasGemini) throw err;
      routerError = err instanceof Error ? err : new Error('Router failed.');
    }
  }

  if (hasGemini) {
    if (routerError) {
      params.onStatus('All Router keys failed. Falling back to Gemini...', 0, 0);
    }
    await streamViaGemini(tracked);
    return;
  }

  throw routerError ?? new Error('No Router entries configured. Add one in Settings > Server Env.');
}

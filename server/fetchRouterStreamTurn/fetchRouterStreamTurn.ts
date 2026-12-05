import { buildRouterEndpoint } from '../buildRouterEndpoint/buildRouterEndpoint.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';

const DEFAULT_ROUTER_MODEL = 'gpt-4o-mini';

export interface RouterToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface StreamDeltaToolCall {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

interface RouterChunkPayload {
  choices?: Array<{
    delta?: { content?: string; tool_calls?: StreamDeltaToolCall[] };
    message?: { content?: string; tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }> };
  }>;
}

function mergeDeltaToolCalls(
  target: Map<number, RouterToolCall>,
  deltas: StreamDeltaToolCall[] | undefined
): void {
  if (!deltas) return;
  for (let idx = 0; idx < deltas.length; idx++) {
    const tc = deltas[idx];
    const slot = typeof tc.index === 'number' ? tc.index : idx;
    const prev = target.get(slot) ?? { id: `call-${slot}`, type: 'function' as const, function: { name: '', arguments: '' } };
    if (tc.id) prev.id = tc.id;
    if (tc.function?.name) prev.function.name += tc.function.name;
    if (tc.function?.arguments) prev.function.arguments += tc.function.arguments;
    target.set(slot, prev);
  }
}

export function processRouterSseLines(
  lines: string[],
  toolMap: Map<number, RouterToolCall>,
  onContent: (chunk: string) => void
): void {
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const parsed = JSON.parse(payload) as RouterChunkPayload;
      const choice = parsed.choices?.[0];
      const chunk = choice?.delta?.content ?? choice?.message?.content ?? '';
      if (chunk) onContent(chunk);
      mergeDeltaToolCalls(toolMap, choice?.delta?.tool_calls);
      if (choice?.message?.tool_calls && toolMap.size === 0) {
        choice.message.tool_calls.forEach((tc, idx) => {
          toolMap.set(idx, {
            id: tc.id || `call-${idx}`,
            type: 'function',
            function: { name: tc.function?.name ?? '', arguments: tc.function?.arguments ?? '' },
          });
        });
      }
    } catch {
      // Ignore partial SSE JSON fragments.
    }
  }
}

export async function fetchRouterStreamTurn(params: {
  uid?: string;
  messages: Array<Record<string, unknown>>;
  tools: unknown[];
  signal: AbortSignal;
  onDelta: (text: string) => void;
}): Promise<{ content: string; toolCalls: RouterToolCall[]; model: string }> {
  const { attempts } = manageProviderPools({ mode: 'acquire', provider: 'router', uid: params.uid });
  if (attempts.length === 0) {
    throw new Error('No Router entries configured. Add one in Settings > Server Env.');
  }

  let lastErr = 'All Router entries failed.';
  for (let i = 0; i < attempts.length; i++) {
    if (params.signal.aborted) return { content: '', toolCalls: [], model: DEFAULT_ROUTER_MODEL };
    const attempt = attempts[i];
    const { entry } = attempt;
    const model = entry.model || DEFAULT_ROUTER_MODEL;
    let emitted = false;

    try {
      const res = await fetch(buildRouterEndpoint(entry.url ?? ''), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.apiKey}` },
        signal: params.signal,
        body: JSON.stringify({ model, stream: true, messages: params.messages, tools: params.tools }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        const hasImages = params.messages.some((m) => Array.isArray(m.content) && m.content.some((p) => (p as { type?: string }).type === 'image_url'));
        const visionRejected = (res.status === 400 || res.status === 422) && hasImages && /image|vision|multimodal|content/i.test(errBody);
        lastErr = visionRejected
          ? `Router model "${model}" rejected the image input (HTTP ${res.status}): choose a vision-capable model in Settings > Server Env.`
          : `Router "${entry.label}" returned HTTP ${res.status}.`;
        const retryable = [401, 403, 408, 429, 500, 502, 503, 504].includes(res.status) || visionRejected;
        if (retryable && i + 1 < attempts.length) continue;
        throw new Error(lastErr);
      }

      manageProviderPools({ mode: 'commit', provider: 'router', usedIndex: attempt.index, uid: params.uid });
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('application/json') || !res.body) {
        const json = (await res.json()) as RouterChunkPayload;
        const msg = json.choices?.[0]?.message;
        const text = msg?.content ?? '';
        if (text) params.onDelta(text);
        const toolCalls = (msg?.tool_calls ?? []).map((tc, idx) => ({
          id: tc.id || `call-${idx}`,
          type: 'function' as const,
          function: { name: tc.function?.name ?? '', arguments: tc.function?.arguments ?? '' },
        }));
        return { content: text, toolCalls, model };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let content = '';
      const toolMap = new Map<number, RouterToolCall>();

      const handleChunk = (chunk: string) => {
        emitted = true;
        content += chunk;
        params.onDelta(chunk);
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          if (buffer.trim()) processRouterSseLines(buffer.split('\n'), toolMap, handleChunk);
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        processRouterSseLines(lines, toolMap, handleChunk);
      }

      const toolCalls = Array.from(toolMap.entries())
        .sort(([a], [b]) => a - b)
        .map(([, tc]) => tc)
        .filter((tc) => tc.function.name.length > 0);
      return { content, toolCalls, model };
    } catch (err) {
      if (params.signal.aborted) throw err;
      lastErr = err instanceof Error ? err.message : `Router "${entry.label}" failed.`;
      if (emitted || i + 1 >= attempts.length) throw new Error(lastErr);
    }
  }
  throw new Error(lastErr);
}

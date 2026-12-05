import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';

export async function streamRouterReply(params: {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  maxNewTokens?: number;
  signal: AbortSignal;
  onToken: (fullText: string) => void;
  onStatus?: (detail: string) => void;
}): Promise<string> {
  const response = await fetch('/api/router/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await buildFirebaseAuthHeaders()),
    },
    signal: params.signal,
    body: JSON.stringify({
      messages: params.messages,
      maxNewTokens: params.maxNewTokens ?? 1536,
    }),
  });

  if (!response.ok || !response.body) {
    const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errPayload?.error || `Router proxy failed with HTTP ${response.status}.`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let accumulated = '';

  const processLines = (lines: string[]) => {
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line) {
        currentEvent = 'message';
        continue;
      }
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
        continue;
      }
      if (!line.startsWith('data:')) continue;
      const jsonText = line.slice(5).trim();
      if (!jsonText) continue;

      const data = JSON.parse(jsonText) as { text?: string; detail?: string; error?: string };
      if (currentEvent === 'status' && data.detail) {
        params.onStatus?.(data.detail);
      } else if (currentEvent === 'delta' && typeof data.text === 'string') {
        accumulated += data.text;
        params.onToken(accumulated);
      } else if (currentEvent === 'error') {
        throw new Error(data.error || 'Router streaming error.');
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      if (buffer.trim()) processLines(buffer.split('\n'));
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    processLines(lines);
  }

  return accumulated;
}

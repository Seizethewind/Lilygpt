import type { Request, Response } from 'express';
import { resolveRuntimeSecrets } from '../resolveRuntimeSecrets/resolveRuntimeSecrets.ts';
import { runAgentTurn } from '../runAgentTurn/runAgentTurn.ts';
import type {
  ServerAttachedDocument,
  ServerChatMessage,
} from '../serverTypes/serverTypes.ts';

export async function handleAgentChatRequest(req: Request, res: Response): Promise<void> {
  const body = req.body as {
    messages?: ServerChatMessage[];
    documents?: ServerAttachedDocument[];
    webSearchEnabled?: boolean;
  };

  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'At least one message is required.' });
    return;
  }

  const messages = body.messages.filter(
    (m) =>
      m &&
      (m.role === 'user' || m.role === 'assistant') &&
      typeof m.content === 'string'
  );

  if (messages.length === 0) {
    res.status(400).json({ error: 'Messages array contained no valid entries.' });
    return;
  }

  const documents = Array.isArray(body.documents) ? body.documents : [];
  const webSearchEnabled = body.webSearchEnabled !== false;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  const emitEvent = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    await runAgentTurn({
      messages,
      documents,
      webSearchEnabled,
      geminiApiKey: resolveRuntimeSecrets(req).geminiApiKey,
      signal: abortController.signal,
      onTrace: (trace) => emitEvent('trace', trace),
      onDelta: (text) => emitEvent('delta', { text }),
      onSources: (sources) => emitEvent('sources', { sources }),
    });
    emitEvent('done', { ok: true });
  } catch (err) {
    if (!abortController.signal.aborted) {
      const rawMessage = err instanceof Error ? err.message : 'Unexpected agent error.';
      emitEvent('error', { error: rawMessage });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}

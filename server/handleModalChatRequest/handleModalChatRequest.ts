import type { Request, Response } from 'express';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { resolveRuntimeSecrets } from '../resolveRuntimeSecrets/resolveRuntimeSecrets.ts';
import type { ModalChatMessage, ModalChatRequest } from '../serverTypes/serverTypes.ts';
import { streamModalChat } from '../streamModalChat/streamModalChat.ts';

export async function handleModalChatRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const body = req.body as Partial<ModalChatRequest>;
  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'At least one chat message is required.' });
    return;
  }

  const messages: ModalChatMessage[] = body.messages.filter(
    (m): m is ModalChatMessage =>
      Boolean(m) &&
      (m.role === 'system' || m.role === 'user' || m.role === 'assistant') &&
      typeof m.content === 'string'
  );

  if (messages.length === 0) {
    res.status(400).json({ error: 'Messages array contained no valid entries.' });
    return;
  }

  const maxNewTokens =
    typeof body.maxNewTokens === 'number' && body.maxNewTokens > 0
      ? Math.min(2048, Math.round(body.maxNewTokens))
      : 768;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  const emit = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    await streamModalChat({
      messages,
      maxNewTokens,
      secrets: resolveRuntimeSecrets(req),
      signal: abortController.signal,
      onStatus: (detail, slot, totalKeys) => emit('status', { detail, slot, totalKeys }),
      onDelta: (text) => emit('delta', { text }),
      onSlotCommitted: (slot, totalKeys, model) => emit('slot', { slot, totalKeys, model }),
    });
    emit('done', { ok: true });
  } catch (err) {
    if (!abortController.signal.aborted) {
      const message = err instanceof Error ? err.message : 'Modal GPU proxy failed.';
      emit('error', { error: message });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
}

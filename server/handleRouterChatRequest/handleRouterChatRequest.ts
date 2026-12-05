import type { Request, Response } from 'express';
import { composeLilyAiSystemPrompt } from '../../LilyAi/promptBuilder.ts';
import { loadLilyAiProfile } from '../lilyAiProfileStore/lilyAiProfileStore.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import type { RouterChatMessage, RouterChatRequest } from '../serverTypes/serverTypes.ts';
import { streamRouterChat } from '../streamRouterChat/streamRouterChat.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

export async function handleRouterChatRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const body = req.body as Partial<RouterChatRequest>;
  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'At least one chat message is required.' });
    return;
  }

  const messages: RouterChatMessage[] = body.messages.filter(
    (m): m is RouterChatMessage =>
      Boolean(m) &&
      (m.role === 'system' || m.role === 'user' || m.role === 'assistant') &&
      typeof m.content === 'string'
  );

  if (messages.length === 0) {
    res.status(400).json({ error: 'Messages array contained no valid entries.' });
    return;
  }

  await syncProviderPools(user.uid);

  const maxNewTokens =
    typeof body.maxNewTokens === 'number' && body.maxNewTokens > 0
      ? Math.min(2048, Math.round(body.maxNewTokens))
      : 768;

  if (!messages.some((m) => m.role === 'system')) {
    const overrides = await loadLilyAiProfile(user.uid);
    messages.unshift({
      role: 'system',
      content: composeLilyAiSystemPrompt({ channel: 'web', engine: 'router', overrides }),
    });
  }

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
    await streamRouterChat({
      uid: user.uid,
      messages,
      maxNewTokens,
      signal: abortController.signal,
      onStatus: (detail, slot, totalKeys) => emit('status', { detail, slot, totalKeys }),
      onDelta: (text) => emit('delta', { text }),
      onSlotCommitted: (slot, totalKeys, model) => emit('slot', { slot, totalKeys, model }),
    });
    emit('done', { ok: true });
  } catch (err) {
    if (!abortController.signal.aborted) {
      const message = err instanceof Error ? err.message : 'Router chat failed.';
      emit('error', { error: message });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
}

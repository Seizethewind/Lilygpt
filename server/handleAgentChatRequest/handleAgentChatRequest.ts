import type { Request, Response } from 'express';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { runAgentTurn } from '../runAgentTurn/runAgentTurn.ts';
import { runRouterAgentTurn } from '../runRouterAgentTurn/runRouterAgentTurn.ts';
import type {
  ServerAttachedDocument,
  ServerChatMessage,
  SpecialistProviderMode,
} from '../serverTypes/serverTypes.ts';

function resolveProvider(preferred: SpecialistProviderMode): 'gemini' | 'router' {
  const hasGemini = manageProviderPools({ mode: 'count', provider: 'gemini' }).count > 0;
  const hasRouter = manageProviderPools({ mode: 'count', provider: 'router' }).count > 0;

  if (preferred === 'router') return 'router';
  if (preferred === 'gemini') return 'gemini';
  if (!hasGemini && hasRouter) return 'router';
  return 'gemini';
}

export async function handleAgentChatRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const body = req.body as {
    messages?: ServerChatMessage[];
    documents?: ServerAttachedDocument[];
    webSearchEnabled?: boolean;
    preferredProvider?: SpecialistProviderMode;
  };

  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'At least one message is required.' });
    return;
  }

  const messages = body.messages.filter(
    (m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
  );

  if (messages.length === 0) {
    res.status(400).json({ error: 'Messages array contained no valid entries.' });
    return;
  }

  const documents = Array.isArray(body.documents) ? body.documents : [];
  const webSearchEnabled = body.webSearchEnabled !== false;
  const preferredProvider = body.preferredProvider ?? 'auto';
  const chosenProvider = resolveProvider(preferredProvider);

  const authHeader = req.headers.authorization;
  const googleAccessToken =
    typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : undefined;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  const emitEvent = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    const runner = chosenProvider === 'router' ? runRouterAgentTurn : runAgentTurn;
    await runner({
      messages,
      documents,
      webSearchEnabled,
      googleAccessToken,
      signal: abortController.signal,
      onTrace: (trace) => emitEvent('trace', trace),
      onDelta: (text) => emitEvent('delta', { text }),
      onSources: (sources) => emitEvent('sources', { sources }),
      onProposal: (proposal) => emitEvent('proposal', proposal),
    });
    emitEvent('done', { ok: true, provider: chosenProvider });
  } catch (err) {
    if (!abortController.signal.aborted) {
      const rawMessage = err instanceof Error ? err.message : 'Unexpected agent error.';
      emitEvent('error', { error: rawMessage });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
}

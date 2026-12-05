import type { Request, Response } from 'express';
import { loadLilyAiProfile } from '../lilyAiProfileStore/lilyAiProfileStore.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { runAgentTurn } from '../runAgentTurn/runAgentTurn.ts';
import { runRouterAgentTurn } from '../runRouterAgentTurn/runRouterAgentTurn.ts';
import type {
  AgentResponseFormat,
  ServerAttachedDocument,
  ServerChatMessage,
  SpecialistProviderMode,
} from '../serverTypes/serverTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

type RunnerId = 'router' | 'gemini';

/**
 * Auto mode: the router runs first (it tries every key itself) and Gemini is the final fallback.
 * An explicit router or gemini choice stays strict.
 */
function planProviders(preferred: SpecialistProviderMode, uid: string): RunnerId[] {
  if (preferred === 'router') return ['router'];
  if (preferred === 'gemini') return ['gemini'];

  const plan: RunnerId[] = [];
  if (manageProviderPools({ mode: 'count', provider: 'router', uid }).count > 0) plan.push('router');
  if (manageProviderPools({ mode: 'count', provider: 'gemini', uid }).count > 0) plan.push('gemini');
  // Nothing configured: run the router so the error tells the user to add a Router entry.
  return plan.length > 0 ? plan : ['router'];
}

export async function handleAgentChatRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const body = req.body as {
    messages?: ServerChatMessage[];
    documents?: ServerAttachedDocument[];
    webSearchEnabled?: boolean;
    responseFormat?: AgentResponseFormat;
    preferredProvider?: SpecialistProviderMode;
    memoryContext?: string;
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

  await syncProviderPools(user.uid);
  const documents = Array.isArray(body.documents) ? body.documents : [];
  const webSearchEnabled = body.webSearchEnabled !== false;
  const responseFormat: AgentResponseFormat = body.responseFormat === 'json' ? 'json' : 'text';
  const preferredProvider = body.preferredProvider ?? 'auto';
  const memoryContext = typeof body.memoryContext === 'string' ? body.memoryContext : undefined;
  const plan = planProviders(preferredProvider, user.uid);
  const lilyAiOverrides = await loadLilyAiProfile(user.uid);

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

  // Once text or a proposal has reached the user, a fallback would duplicate it, so we stop falling back.
  let emittedOutput = false;

  try {
    for (let i = 0; i < plan.length; i++) {
      const provider = plan[i];
      const runner = provider === 'router' ? runRouterAgentTurn : runAgentTurn;
      try {
        await runner({
          messages,
          documents,
          webSearchEnabled,
          responseFormat,
          channel: 'web',
          lilyAiOverrides,
          memoryContext,
          userId: user.uid,
          googleAccessToken,
          signal: abortController.signal,
          onTrace: (trace) => emitEvent('trace', trace),
          onDelta: (text) => {
            emittedOutput = true;
            emitEvent('delta', { text });
          },
          onSources: (sources) => emitEvent('sources', { sources }),
          onProposal: (proposal) => {
            emittedOutput = true;
            emitEvent('proposal', proposal);
          },
        });
        emitEvent('done', { ok: true, provider });
        break;
      } catch (err) {
        if (abortController.signal.aborted) break;
        if (emittedOutput || i + 1 >= plan.length) throw err;
        emitEvent('trace', {
          id: `fallback-${provider}-${Date.now()}`,
          type: 'thinking',
          label: 'Router unavailable · switching to Gemini',
          detail: err instanceof Error ? err.message : 'All Router keys failed.',
          status: 'completed',
        });
      }
    }
  } catch (err) {
    if (!abortController.signal.aborted) {
      const rawMessage = err instanceof Error ? err.message : 'Unexpected agent error.';
      emitEvent('error', { error: rawMessage });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
}

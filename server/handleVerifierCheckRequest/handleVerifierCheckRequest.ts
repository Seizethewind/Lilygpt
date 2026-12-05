import type { Request, Response } from 'express';
import { loadLilyAiProfile } from '../lilyAiProfileStore/lilyAiProfileStore.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { resolveVerifierPool } from '../resolveVerifierPool/resolveVerifierPool.ts';
import type { VerifierCheckRequest } from '../serverTypes/serverTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';
import { verifyWithGemini } from '../verifyWithGemini/verifyWithGemini.ts';
import { verifyWithRouter } from '../verifyWithRouter/verifyWithRouter.ts';

export async function handleVerifierCheckRequest(
  req: Request,
  res: Response
): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const body = req.body as Partial<VerifierCheckRequest>;
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  const localDraft = typeof body?.localDraft === 'string' ? body.localDraft.trim() : '';

  if (!prompt || !localDraft) {
    res.status(400).json({ error: 'Both prompt and localDraft are required for verification.' });
    return;
  }

  await syncProviderPools(user.uid);
  const lilyAiOverrides = await loadLilyAiProfile(user.uid);
  const payload: VerifierCheckRequest = {
    uid: user.uid,
    prompt,
    localDraft,
    toolTrace: Array.isArray(body.toolTrace) ? body.toolTrace : [],
    documents: Array.isArray(body.documents) ? body.documents : [],
    preferredProvider: body.preferredProvider ?? 'auto',
    attemptNumber: typeof body.attemptNumber === 'number' ? body.attemptNumber : undefined,
    maxAttempts: typeof body.maxAttempts === 'number' ? body.maxAttempts : undefined,
    lilyAiOverrides,
  };

  const hasGemini = manageProviderPools({ mode: 'count', provider: 'gemini', uid: user.uid }).count > 0;
  const hasRouter =
    manageProviderPools({ mode: 'count', provider: resolveVerifierPool(user.uid), uid: user.uid }).count > 0;

  try {
    // Explicit choices stay strict.
    if (payload.preferredProvider === 'router') {
      res.json(await verifyWithRouter(payload));
      return;
    }

    if (payload.preferredProvider === 'gemini') {
      res.json(await verifyWithGemini(payload));
      return;
    }

    // Auto: router first (every key in the pool is tried), Gemini only as the final fallback.
    if (hasRouter) {
      try {
        res.json(await verifyWithRouter(payload));
        return;
      } catch (routerErr) {
        if (!hasGemini) throw routerErr;
      }
    }

    if (hasGemini) {
      res.json(await verifyWithGemini(payload));
      return;
    }

    res.status(503).json({
      error:
        'No correction verifier is configured. Add a Router, Verifier or Gemini entry in Settings > Server Env.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Verification check failed.';
    res.status(502).json({ error: message });
  }
}

import type { Request, Response } from 'express';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import type { VerifierCheckRequest } from '../serverTypes/serverTypes.ts';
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

  const payload: VerifierCheckRequest = {
    prompt,
    localDraft,
    toolTrace: Array.isArray(body.toolTrace) ? body.toolTrace : [],
    documents: Array.isArray(body.documents) ? body.documents : [],
    preferredProvider: body.preferredProvider ?? 'auto',
    attemptNumber: typeof body.attemptNumber === 'number' ? body.attemptNumber : undefined,
    maxAttempts: typeof body.maxAttempts === 'number' ? body.maxAttempts : undefined,
  };

  const hasGemini = manageProviderPools({ mode: 'count', provider: 'gemini' }).count > 0;
  const hasRouter = manageProviderPools({ mode: 'count', provider: 'router' }).count > 0;

  try {
    if (payload.preferredProvider === 'router') {
      res.json(await verifyWithRouter(payload));
      return;
    }

    if (payload.preferredProvider === 'gemini') {
      res.json(await verifyWithGemini(payload));
      return;
    }

    if (hasRouter && !hasGemini) {
      res.json(await verifyWithRouter(payload));
      return;
    }

    if (hasGemini) {
      res.json(await verifyWithGemini(payload));
      return;
    }

    res.status(503).json({
      error:
        'No correction verifier is configured. Add a Gemini or Router entry in Settings > Server Env.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Verification check failed.';
    res.status(502).json({ error: message });
  }
}

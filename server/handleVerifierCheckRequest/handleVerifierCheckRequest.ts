import type { Request, Response } from 'express';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { resolveRuntimeSecrets } from '../resolveRuntimeSecrets/resolveRuntimeSecrets.ts';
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

  const secrets = resolveRuntimeSecrets(req);
  const hasGemini = Boolean(secrets.geminiApiKey);
  const hasRouter = Boolean(secrets.verifierRouterUrl && secrets.verifierApiKey);

  try {
    if (payload.preferredProvider === 'router') {
      res.json(await verifyWithRouter(payload, secrets));
      return;
    }

    if (payload.preferredProvider === 'gemini') {
      res.json(await verifyWithGemini(payload, secrets.geminiApiKey));
      return;
    }

    if (hasRouter && !hasGemini) {
      res.json(await verifyWithRouter(payload, secrets));
      return;
    }

    if (hasGemini) {
      res.json(await verifyWithGemini(payload, secrets.geminiApiKey));
      return;
    }

    res.status(503).json({
      error:
        'No correction verifier is configured. Set GEMINI_API_KEY or VERIFIER_ROUTER_URL + VERIFIER_API_KEY in Settings > Secrets.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Verification check failed.';
    res.status(502).json({ error: message });
  }
}

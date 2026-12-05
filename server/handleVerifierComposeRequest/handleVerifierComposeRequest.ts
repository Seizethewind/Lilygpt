import type { Request, Response } from 'express';
import { composeVerificationOutcome } from '../composeVerificationOutcome/composeVerificationOutcome.ts';
import { loadLilyAiProfile } from '../lilyAiProfileStore/lilyAiProfileStore.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import type { VerifierComposeRequest } from '../serverTypes/serverTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

export async function handleVerifierComposeRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const body = req.body as Partial<VerifierComposeRequest>;
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  const finalDraft = typeof body?.finalDraft === 'string' ? body.finalDraft.trim() : '';

  if (!prompt || !finalDraft) {
    res.status(400).json({ error: 'prompt and finalDraft are required.' });
    return;
  }

  await syncProviderPools(user.uid);
  const lilyAiOverrides = await loadLilyAiProfile(user.uid);
  const payload: VerifierComposeRequest = {
    uid: user.uid,
    prompt,
    finalDraft,
    toolTrace: Array.isArray(body.toolTrace) ? body.toolTrace : [],
    succeeded: Boolean(body.succeeded),
    attemptsUsed: Math.max(1, Number(body.attemptsUsed ?? 1) || 1),
    maxAttempts: Math.min(10, Math.max(1, Number(body.maxAttempts ?? 10) || 10)),
    issues: Array.isArray(body.issues) ? body.issues.map(String) : [],
    preferredProvider: body.preferredProvider ?? 'auto',
    lilyAiOverrides,
  };

  try {
    const composed = await composeVerificationOutcome(payload);
    res.json(composed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to compose verification report.';
    res.status(502).json({ error: message });
  }
}

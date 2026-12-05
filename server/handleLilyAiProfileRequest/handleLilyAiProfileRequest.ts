import type { Request, Response } from 'express';
import { hasCustomLilyAiOverrides } from '../../LilyAi/overrideSanitizer.ts';
import { loadLilyAiProfile, resetLilyAiProfile, saveLilyAiProfile } from '../lilyAiProfileStore/lilyAiProfileStore.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';

export async function handleLilyAiProfileRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const method = req.method.toUpperCase();
  try {
    if (method === 'GET') {
      const overrides = await loadLilyAiProfile(user.uid);
      res.json({ ok: true, overrides, customized: hasCustomLilyAiOverrides(overrides) });
      return;
    }

    if (method === 'POST' || method === 'PUT') {
      const payload = req.body && typeof req.body === 'object' && 'overrides' in (req.body as Record<string, unknown>)
        ? (req.body as { overrides?: unknown }).overrides
        : req.body;
      const overrides = await saveLilyAiProfile(user.uid, payload);
      res.json({ ok: true, overrides, customized: hasCustomLilyAiOverrides(overrides) });
      return;
    }

    if (method === 'DELETE') {
      const overrides = await resetLilyAiProfile(user.uid);
      res.json({ ok: true, overrides, customized: false });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update LilyAi profile.' });
  }
}

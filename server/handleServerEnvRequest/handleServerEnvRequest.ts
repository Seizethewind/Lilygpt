import type { Request, Response } from 'express';
import { manageServerEnv } from '../serverEnvRegistry/serverEnvRegistry.ts';
import { verifyFirebaseIdToken } from '../verifyFirebaseIdToken/verifyFirebaseIdToken.ts';

export async function handleServerEnvRequest(req: Request, res: Response): Promise<void> {
  try {
    await verifyFirebaseIdToken(req.headers.authorization);
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unauthorized request.',
    });
    return;
  }

  try {
    if (req.method === 'GET') {
      const { entries } = manageServerEnv({ mode: 'list' });
      res.json({ entries });
      return;
    }

    if (req.method === 'POST') {
      const body = req.body as { name?: unknown; value?: unknown };
      if (typeof body?.name !== 'string' || typeof body?.value !== 'string') {
        res.status(400).json({ error: 'Both variable name and value are required.' });
        return;
      }
      const { entries } = manageServerEnv({ mode: 'set', name: body.name, value: body.value });
      res.json({ entries });
      return;
    }

    if (req.method === 'DELETE') {
      const rawName = typeof req.params.name === 'string' ? req.params.name : '';
      const { entries } = manageServerEnv({ mode: 'clear', name: rawName });
      res.json({ entries });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid environment variable request.',
    });
  }
}

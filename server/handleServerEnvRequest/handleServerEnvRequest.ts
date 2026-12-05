import type { Request, Response } from 'express';
import { deleteProviderEntry } from '../deleteProviderEntry/deleteProviderEntry.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { PROVIDER_IDS } from '../providerPoolState/providerPoolState.ts';
import type { ProviderEntryInput, ProviderId } from '../providerPoolTypes/providerPoolTypes.ts';
import { saveProviderEntry } from '../saveProviderEntry/saveProviderEntry.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';
import { verifyFirebaseIdToken } from '../verifyFirebaseIdToken/verifyFirebaseIdToken.ts';

function readProvider(value: unknown): ProviderId {
  const match = PROVIDER_IDS.find((id) => id === value);
  if (!match) throw new Error('Unknown provider.');
  return match;
}

function readText(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function readAuthTokenHeader(req: Request): string | undefined {
  if (typeof req.headers.authorization === 'string' && req.headers.authorization.trim()) {
    return req.headers.authorization;
  }
  const alt = req.headers['x-firebase-id-token'];
  const raw = Array.isArray(alt) ? alt[0] : alt;
  return typeof raw === 'string' && raw.trim() ? `Bearer ${raw.trim()}` : undefined;
}

/**
 * Server Env API (Firebase sign-in required, strictly scoped per uid):
 *   GET    /api/env                        list the signed-in user's entries + env defaults (keys masked)
 *   POST   /api/env                        add or update one entry for the signed-in user
 *   DELETE /api/env/:provider/:id          remove one saved entry for the signed-in user
 */
export async function handleServerEnvRequest(req: Request, res: Response): Promise<void> {
  let user: { uid: string; email: string | null };
  try {
    user = await verifyFirebaseIdToken(readAuthTokenHeader(req));
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unauthorized request.',
    });
    return;
  }

  try {
    if (req.method === 'GET') {
      await syncProviderPools(user.uid, true);
    } else if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const input: ProviderEntryInput = {
        provider: readProvider(body.provider),
        id: readText(body.id) || undefined,
        label: readText(body.label) ?? '',
        apiKey: readText(body.apiKey),
        url: readText(body.url),
        model: readText(body.model),
      };
      await saveProviderEntry(input, user.uid);
    } else if (req.method === 'DELETE') {
      await deleteProviderEntry(readProvider(req.params.provider), String(req.params.id ?? ''), user.uid);
    } else {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const { pools, persistent } = manageProviderPools({ mode: 'list', uid: user.uid });
    res.json({ pools, persistent });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid Server Env request.',
    });
  }
}

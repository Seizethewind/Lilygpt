import type { Request, Response } from 'express';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { resolveOptionalFirebaseUid } from '../resolveOptionalFirebaseUid/resolveOptionalFirebaseUid.ts';
import type { VerifierBackendStatus } from '../serverTypes/serverTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

export async function handleVerifierStatusRequest(req: Request, res: Response): Promise<void> {
  const uid = await resolveOptionalFirebaseUid(req);
  if (uid) await syncProviderPools(uid);
  const { pools } = manageProviderPools({ mode: 'list', uid });
  const gemini = pools.find((pool) => pool.provider === 'gemini');
  const verifier = pools.find((pool) => pool.provider === 'verifier');
  const router = pools.find((pool) => pool.provider === 'router');
  const active = (verifier?.entries.length ?? 0) > 0 ? verifier : router;

  const status: VerifierBackendStatus = {
    geminiConfigured: (gemini?.entries.length ?? 0) > 0,
    routerConfigured: (active?.entries.length ?? 0) > 0,
    routerModel: active?.entries[0]?.model || 'gpt-4o-mini',
  };
  res.json(status);
}

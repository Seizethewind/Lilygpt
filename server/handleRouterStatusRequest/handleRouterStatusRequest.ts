import type { Request, Response } from 'express';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { resolveOptionalFirebaseUid } from '../resolveOptionalFirebaseUid/resolveOptionalFirebaseUid.ts';
import type { RouterStatusResponse } from '../serverTypes/serverTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

export async function handleRouterStatusRequest(req: Request, res: Response): Promise<void> {
  const uid = await resolveOptionalFirebaseUid(req);
  if (uid) await syncProviderPools(uid);
  const { pools } = manageProviderPools({ mode: 'list', uid });
  const router = pools.find((pool) => pool.provider === 'router');
  const entries = router?.entries ?? [];

  const payload: RouterStatusResponse = {
    configured: entries.length > 0,
    urlConfigured: entries.some((entry) => Boolean(entry.url)),
    keyCount: entries.length,
    nextSlot: router?.nextSlot ?? 1,
    lastUsedSlot: router?.lastUsedSlot ?? null,
    model: entries[0]?.model || 'gpt-4o-mini',
  };

  res.json(payload);
}

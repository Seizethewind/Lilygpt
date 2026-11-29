import type { Request, Response } from 'express';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import type { RouterStatusResponse } from '../serverTypes/serverTypes.ts';

export function handleRouterStatusRequest(_req: Request, res: Response): void {
  const { pools } = manageProviderPools({ mode: 'list' });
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

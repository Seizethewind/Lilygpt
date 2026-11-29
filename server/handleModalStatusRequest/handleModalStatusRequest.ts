import type { Request, Response } from 'express';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import type { ModalStatusResponse } from '../serverTypes/serverTypes.ts';

export function handleModalStatusRequest(_req: Request, res: Response): void {
  const { pools } = manageProviderPools({ mode: 'list' });
  const modal = pools.find((pool) => pool.provider === 'modal');
  const entries = modal?.entries ?? [];

  const payload: ModalStatusResponse = {
    configured: entries.length > 0,
    urlConfigured: entries.some((entry) => Boolean(entry.url)),
    keyCount: entries.length,
    nextSlot: modal?.nextSlot ?? 1,
    lastUsedSlot: modal?.lastUsedSlot ?? null,
    model: entries[0]?.model || 'Qwen/Qwen3-0.6B',
  };

  res.json(payload);
}

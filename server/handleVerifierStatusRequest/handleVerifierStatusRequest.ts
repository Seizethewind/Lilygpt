import type { Request, Response } from 'express';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import type { VerifierBackendStatus } from '../serverTypes/serverTypes.ts';

export function handleVerifierStatusRequest(_req: Request, res: Response): void {
  const { pools } = manageProviderPools({ mode: 'list' });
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

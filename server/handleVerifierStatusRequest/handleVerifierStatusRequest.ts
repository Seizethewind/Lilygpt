import type { Request, Response } from 'express';
import { manageServerEnv } from '../serverEnvRegistry/serverEnvRegistry.ts';
import type { VerifierBackendStatus } from '../serverTypes/serverTypes.ts';

export function handleVerifierStatusRequest(_req: Request, res: Response): void {
  const geminiKeys = manageServerEnv({ mode: 'acquireKeys', name: 'GEMINI_API_KEY' }).attempts;
  const routerKeys = (process.env.VERIFIER_API_KEY ?? '').split(',').map((k) => k.trim()).filter(Boolean);
  const status: VerifierBackendStatus = {
    geminiConfigured: geminiKeys.length > 0,
    routerConfigured: Boolean(process.env.VERIFIER_ROUTER_URL?.trim() && routerKeys.length > 0),
    routerModel: process.env.VERIFIER_MODEL?.trim() || 'gpt-4o-mini',
  };
  res.json(status);
}

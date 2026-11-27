import type { Request, Response } from 'express';
import type { VerifierBackendStatus } from '../serverTypes/serverTypes.ts';

export function handleVerifierStatusRequest(_req: Request, res: Response): void {
  const status: VerifierBackendStatus = {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    routerConfigured: Boolean(
      process.env.VERIFIER_ROUTER_URL?.trim() && process.env.VERIFIER_API_KEY?.trim()
    ),
    routerModel: process.env.VERIFIER_MODEL?.trim() || 'gpt-4o-mini',
  };
  res.json(status);
}

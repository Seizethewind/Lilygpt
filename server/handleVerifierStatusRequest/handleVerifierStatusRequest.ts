import type { Request, Response } from 'express';
import { resolveRuntimeSecrets } from '../resolveRuntimeSecrets/resolveRuntimeSecrets.ts';
import type { VerifierBackendStatus } from '../serverTypes/serverTypes.ts';

export function handleVerifierStatusRequest(req: Request, res: Response): void {
  const secrets = resolveRuntimeSecrets(req);
  const status: VerifierBackendStatus = {
    geminiConfigured: Boolean(secrets.geminiApiKey),
    routerConfigured: Boolean(secrets.verifierRouterUrl && secrets.verifierApiKey),
    routerModel: secrets.verifierModel,
  };
  res.json(status);
}

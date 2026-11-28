import type { Request, Response } from 'express';
import { manageModalKeyRing } from '../modalKeyRing/modalKeyRing.ts';
import { resolveRuntimeSecrets } from '../resolveRuntimeSecrets/resolveRuntimeSecrets.ts';
import type { ModalStatusResponse } from '../serverTypes/serverTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

export function handleModalStatusRequest(req: Request, res: Response): void {
  const secrets = resolveRuntimeSecrets(req);
  let urlConfigured = false;
  if (secrets.modalApiUrl) {
    try {
      validateRouterUrl(secrets.modalApiUrl, 'MODAL_API_URL');
      urlConfigured = true;
    } catch {
      urlConfigured = false;
    }
  }

  const { status } = manageModalKeyRing({ mode: 'status' }, secrets.modalApiKeys);
  const payload: ModalStatusResponse = {
    configured: urlConfigured && status.keyCount > 0,
    urlConfigured,
    keyCount: status.keyCount,
    nextSlot: status.nextSlot,
    lastUsedSlot: status.lastUsedSlot,
    model: secrets.modalModel,
  };

  res.json(payload);
}

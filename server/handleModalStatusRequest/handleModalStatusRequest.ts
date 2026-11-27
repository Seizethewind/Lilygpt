import type { Request, Response } from 'express';
import { manageModalKeyRing } from '../modalKeyRing/modalKeyRing.ts';
import type { ModalStatusResponse } from '../serverTypes/serverTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

export function handleModalStatusRequest(_req: Request, res: Response): void {
  const rawUrl = process.env.MODAL_API_URL?.trim() ?? '';
  let urlConfigured = false;
  if (rawUrl) {
    try {
      validateRouterUrl(rawUrl, 'MODAL_API_URL');
      urlConfigured = true;
    } catch {
      urlConfigured = false;
    }
  }

  const { status } = manageModalKeyRing({ mode: 'status' });
  const payload: ModalStatusResponse = {
    configured: urlConfigured && status.keyCount > 0,
    urlConfigured,
    keyCount: status.keyCount,
    nextSlot: status.nextSlot,
    lastUsedSlot: status.lastUsedSlot,
    model: process.env.MODAL_MODEL?.trim() || 'Qwen/Qwen3-0.6B',
  };

  res.json(payload);
}

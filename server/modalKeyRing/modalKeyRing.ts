import { manageServerEnv } from '../serverEnvRegistry/serverEnvRegistry.ts';
import type { ServerEnvKeyAttempt } from '../serverTypes/serverTypes.ts';

export type ModalKeyAttempt = ServerEnvKeyAttempt;

export interface ModalKeyStatus {
  keyCount: number;
  nextSlot: number;
  lastUsedSlot: number | null;
}

export function manageModalKeyRing(
  action: { mode: 'status' } | { mode: 'acquire' } | { mode: 'commit'; usedIndex: number }
): {
  status: ModalKeyStatus;
  attempts: ModalKeyAttempt[];
} {
  if (action.mode === 'status') {
    const { entries } = manageServerEnv({ mode: 'list' });
    const modal = entries.find((e) => e.name === 'MODAL_API_KEYS');
    return {
      status: {
        keyCount: modal?.keyCount ?? 0,
        nextSlot: modal?.nextSlot ?? 1,
        lastUsedSlot: modal?.lastUsedSlot ?? null,
      },
      attempts: [],
    };
  }

  if (action.mode === 'commit') {
    const res = manageServerEnv({
      mode: 'commitKey',
      name: 'MODAL_API_KEYS',
      usedIndex: action.usedIndex,
    });
    const keys = (process.env.MODAL_API_KEYS ?? '').split(',').map((v) => v.trim()).filter(Boolean);
    return {
      status: { keyCount: keys.length, nextSlot: res.nextSlot, lastUsedSlot: res.lastUsedSlot },
      attempts: [],
    };
  }

  const res = manageServerEnv({ mode: 'acquireKeys', name: 'MODAL_API_KEYS' });
  return {
    status: {
      keyCount: res.attempts.length,
      nextSlot: res.nextSlot,
      lastUsedSlot: res.lastUsedSlot,
    },
    attempts: res.attempts,
  };
}

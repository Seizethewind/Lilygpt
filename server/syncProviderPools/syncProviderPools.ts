import { normalizeStoredPools } from '../normalizeStoredPools/normalizeStoredPools.ts';
import {
  normalizePoolUid,
  providerPoolsKvKey,
  providerPoolState,
  setUserStoredPools,
} from '../providerPoolState/providerPoolState.ts';

const CACHE_TTL_MS = 60_000;

/**
 * Refreshes one user's (or default) in-memory pools from KV.
 * Supports legacy `(force?: boolean)` and user-scoped `(uid?: string, force?: boolean)`.
 */
export async function syncProviderPools(uidOrForce?: string | boolean, forceArg = false): Promise<void> {
  const kv = providerPoolState.kv;
  if (!kv) return;

  const uid = typeof uidOrForce === 'string' ? uidOrForce : undefined;
  const force = typeof uidOrForce === 'boolean' ? uidOrForce : forceArg;
  const keyUid = normalizePoolUid(uid);
  const lastLoaded = providerPoolState.loadedAtByUser.get(keyUid) ?? 0;

  if (!force && Date.now() - lastLoaded < CACHE_TTL_MS) return;

  try {
    const raw = await kv.get(providerPoolsKvKey(uid), 'json');
    setUserStoredPools(uid, normalizeStoredPools(raw));
    providerPoolState.loadedAtByUser.set(keyUid, Date.now());
  } catch {
    // Keep the last known pools if KV is briefly unavailable.
  }
}

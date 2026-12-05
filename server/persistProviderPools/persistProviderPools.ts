import {
  getUserStoredPools,
  normalizePoolUid,
  providerPoolsKvKey,
  providerPoolState,
} from '../providerPoolState/providerPoolState.ts';

/** Writes the user's saved entries to KV. Without a KV binding they stay in memory only. */
export async function persistProviderPools(uid?: string): Promise<void> {
  const kv = providerPoolState.kv;
  if (!kv) return;
  const pools = getUserStoredPools(uid);
  await kv.put(providerPoolsKvKey(uid), JSON.stringify(pools));
  providerPoolState.loadedAtByUser.set(normalizePoolUid(uid), Date.now());
}

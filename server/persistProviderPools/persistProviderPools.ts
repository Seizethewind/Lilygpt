import { PROVIDER_POOLS_KEY, providerPoolState } from '../providerPoolState/providerPoolState.ts';

/** Writes the saved entries to KV. Without a KV binding they stay in memory only. */
export async function persistProviderPools(): Promise<void> {
  const kv = providerPoolState.kv;
  if (!kv) return;
  await kv.put(PROVIDER_POOLS_KEY, JSON.stringify(providerPoolState.stored));
  providerPoolState.loadedAt = Date.now();
}

import { normalizeStoredPools } from '../normalizeStoredPools/normalizeStoredPools.ts';
import { PROVIDER_POOLS_KEY, providerPoolState } from '../providerPoolState/providerPoolState.ts';

const CACHE_TTL_MS = 60_000;

/**
 * Refreshes the in-memory pools from KV. Call once at the start of each API request so every
 * handler can then read pools synchronously. A no-op when no KV namespace is bound.
 */
export async function syncProviderPools(force = false): Promise<void> {
  const kv = providerPoolState.kv;
  if (!kv) return;
  if (!force && Date.now() - providerPoolState.loadedAt < CACHE_TTL_MS) return;

  try {
    const raw = await kv.get(PROVIDER_POOLS_KEY, 'json');
    providerPoolState.stored = normalizeStoredPools(raw);
    providerPoolState.loadedAt = Date.now();
  } catch {
    // Keep the last known pools if KV is briefly unavailable.
  }
}

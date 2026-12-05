import type {
  KvNamespaceLike,
  ProviderEntry,
  ProviderId,
} from '../providerPoolTypes/providerPoolTypes.ts';

export const PROVIDER_POOLS_KEY = 'provider-pools-v1';

export const PROVIDER_IDS: ProviderId[] = ['router', 'verifier', 'gemini', 'mcp'];

/**
 * Per-isolate state. `stored` mirrors what is saved in KV (or only memory when no KV is bound).
 * `rings` tracks round-robin position and is local to this isolate by design.
 */
export const providerPoolState: {
  kv: KvNamespaceLike | null;
  stored: Record<ProviderId, ProviderEntry[]>;
  rings: Record<ProviderId, { nextIndex: number; lastUsedSlot: number | null }>;
  loadedAt: number;
} = {
  kv: null,
  stored: { router: [], verifier: [], gemini: [], mcp: [] },
  rings: {
    router: { nextIndex: 0, lastUsedSlot: null },
    verifier: { nextIndex: 0, lastUsedSlot: null },
    gemini: { nextIndex: 0, lastUsedSlot: null },
    mcp: { nextIndex: 0, lastUsedSlot: null },
  },
  loadedAt: 0,
};

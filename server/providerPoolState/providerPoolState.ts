import type {
  KvNamespaceLike,
  ProviderEntry,
  ProviderId,
} from '../providerPoolTypes/providerPoolTypes.ts';

export const PROVIDER_POOLS_KEY = 'provider-pools-v1';
export const DEFAULT_POOL_UID = '__default__';
export const PROVIDER_IDS: ProviderId[] = ['router', 'verifier', 'gemini', 'mcp'];

type PoolMap = Record<ProviderId, ProviderEntry[]>;
type RingMap = Record<ProviderId, { nextIndex: number; lastUsedSlot: number | null }>;

function emptyPoolMap(): PoolMap {
  return { router: [], verifier: [], gemini: [], mcp: [] };
}

function emptyRingMap(): RingMap {
  return {
    router: { nextIndex: 0, lastUsedSlot: null },
    verifier: { nextIndex: 0, lastUsedSlot: null },
    gemini: { nextIndex: 0, lastUsedSlot: null },
    mcp: { nextIndex: 0, lastUsedSlot: null },
  };
}

export function normalizePoolUid(uid?: string | null): string {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  return clean || DEFAULT_POOL_UID;
}

export function providerPoolsKvKey(uid?: string | null): string {
  const keyUid = normalizePoolUid(uid);
  return keyUid === DEFAULT_POOL_UID ? PROVIDER_POOLS_KEY : `${PROVIDER_POOLS_KEY}:${keyUid}`;
}

export const providerPoolState: {
  kv: KvNamespaceLike | null;
  storedByUser: Map<string, PoolMap>;
  ringsByUser: Map<string, RingMap>;
  loadedAtByUser: Map<string, number>;
} = {
  kv: null,
  storedByUser: new Map(),
  ringsByUser: new Map(),
  loadedAtByUser: new Map(),
};

export function getUserStoredPools(uid?: string | null): PoolMap {
  const key = normalizePoolUid(uid);
  let pools = providerPoolState.storedByUser.get(key);
  if (!pools) {
    pools = emptyPoolMap();
    providerPoolState.storedByUser.set(key, pools);
  }
  return pools;
}

export function setUserStoredPools(uid: string | null | undefined, pools: PoolMap): void {
  providerPoolState.storedByUser.set(normalizePoolUid(uid), pools);
}

export function getUserPoolRings(uid?: string | null): RingMap {
  const key = normalizePoolUid(uid);
  let rings = providerPoolState.ringsByUser.get(key);
  if (!rings) {
    rings = emptyRingMap();
    providerPoolState.ringsByUser.set(key, rings);
  }
  return rings;
}

export function resetProviderPoolTestState(): void {
  providerPoolState.kv = null;
  providerPoolState.storedByUser.clear();
  providerPoolState.ringsByUser.clear();
  providerPoolState.loadedAtByUser.clear();
}

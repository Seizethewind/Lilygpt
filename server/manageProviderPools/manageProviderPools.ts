import {
  getUserPoolRings,
  getUserStoredPools,
  PROVIDER_IDS,
  providerPoolState,
} from '../providerPoolState/providerPoolState.ts';
import type {
  KvNamespaceLike,
  ProviderAttempt,
  ProviderEntry,
  ProviderEntryView,
  ProviderId,
  ProviderPoolView,
} from '../providerPoolTypes/providerPoolTypes.ts';
import { readLegacyEnvEntries } from '../readLegacyEnvEntries/readLegacyEnvEntries.ts';

interface ProviderPoolsResult {
  pools: ProviderPoolView[];
  persistent: boolean;
  attempts: ProviderAttempt[];
  count: number;
}

function effectiveEntries(provider: ProviderId, uid?: string): ProviderEntry[] {
  return [...readLegacyEnvEntries(provider), ...getUserStoredPools(uid)[provider]];
}

function maskKey(key: string): string {
  if (!key) return 'No token';
  return key.length > 4 ? `••••${key.slice(-4)}` : '••••';
}

function wrapIndex(index: number, count: number): number {
  return ((index % count) + count) % count;
}

function toView(entry: ProviderEntry): ProviderEntryView {
  return {
    id: entry.id,
    label: entry.label,
    maskedKey: maskKey(entry.apiKey),
    url: entry.url ?? '',
    model: entry.model ?? '',
    source: entry.id.startsWith('env-') ? 'environment' : 'stored',
  };
}

function buildPoolView(provider: ProviderId, uid?: string): ProviderPoolView {
  const entries = effectiveEntries(provider, uid);
  const ring = getUserPoolRings(uid)[provider];
  const count = entries.length;
  return {
    provider,
    entries: entries.map(toView),
    nextSlot: count > 0 ? wrapIndex(ring.nextIndex, count) + 1 : 1,
    lastUsedSlot: ring.lastUsedSlot && ring.lastUsedSlot <= count ? ring.lastUsedSlot : null,
  };
}

export function manageProviderPools(
  op:
    | { mode: 'configure'; kv: KvNamespaceLike | null }
    | { mode: 'list'; uid?: string }
    | { mode: 'count'; provider: ProviderId; uid?: string }
    | { mode: 'acquire'; provider: ProviderId; uid?: string }
    | { mode: 'commit'; provider: ProviderId; usedIndex: number; uid?: string }
): ProviderPoolsResult {
  if (op.mode === 'configure') {
    providerPoolState.kv = op.kv;
    return { pools: [], persistent: op.kv !== null, attempts: [], count: 0 };
  }

  const persistent = providerPoolState.kv !== null;
  if (op.mode === 'list') {
    return {
      pools: PROVIDER_IDS.map((id) => buildPoolView(id, op.uid)),
      persistent,
      attempts: [],
      count: 0,
    };
  }

  const entries = effectiveEntries(op.provider, op.uid);
  const count = entries.length;
  if (op.mode === 'count' || count === 0) {
    return { pools: [], persistent, attempts: [], count };
  }

  const ring = getUserPoolRings(op.uid)[op.provider];
  if (op.mode === 'commit') {
    const committed = wrapIndex(op.usedIndex, count);
    ring.nextIndex = (committed + 1) % count;
    ring.lastUsedSlot = committed + 1;
    return { pools: [], persistent, attempts: [], count };
  }

  const start = wrapIndex(ring.nextIndex, count);
  const attempts: ProviderAttempt[] = [];
  for (let offset = 0; offset < count; offset++) {
    const index = (start + offset) % count;
    attempts.push({ index, slot: index + 1, entry: entries[index] });
  }
  ring.nextIndex = (start + 1) % count;
  return { pools: [], persistent, attempts, count };
}

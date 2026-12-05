import { PROVIDER_IDS, providerPoolState } from '../providerPoolState/providerPoolState.ts';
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

function effectiveEntries(provider: ProviderId): ProviderEntry[] {
  return [...readLegacyEnvEntries(provider), ...providerPoolState.stored[provider]];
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

function buildPoolView(provider: ProviderId): ProviderPoolView {
  const entries = effectiveEntries(provider);
  const ring = providerPoolState.rings[provider];
  const count = entries.length;
  return {
    provider,
    entries: entries.map(toView),
    nextSlot: count > 0 ? wrapIndex(ring.nextIndex, count) + 1 : 1,
    lastUsedSlot: ring.lastUsedSlot && ring.lastUsedSlot <= count ? ring.lastUsedSlot : null,
  };
}

/**
 * Synchronous operations over the provider pools (reads come from the in-memory copy that
 * syncProviderPools keeps fresh). `acquire` returns every entry in round-robin order, starting
 * after the last one used, so callers can fail over; `commit` records the entry that worked.
 */
export function manageProviderPools(
  op:
    | { mode: 'configure'; kv: KvNamespaceLike | null }
    | { mode: 'list' }
    | { mode: 'count'; provider: ProviderId }
    | { mode: 'acquire'; provider: ProviderId }
    | { mode: 'commit'; provider: ProviderId; usedIndex: number }
): ProviderPoolsResult {
  if (op.mode === 'configure') {
    providerPoolState.kv = op.kv;
    return { pools: [], persistent: op.kv !== null, attempts: [], count: 0 };
  }

  const persistent = providerPoolState.kv !== null;
  if (op.mode === 'list') {
    return { pools: PROVIDER_IDS.map((id) => buildPoolView(id)), persistent, attempts: [], count: 0 };
  }

  const entries = effectiveEntries(op.provider);
  const count = entries.length;
  if (op.mode === 'count' || count === 0) {
    return { pools: [], persistent, attempts: [], count };
  }

  const ring = providerPoolState.rings[op.provider];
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

import { persistProviderPools } from '../persistProviderPools/persistProviderPools.ts';
import { PROVIDER_IDS, providerPoolState } from '../providerPoolState/providerPoolState.ts';
import type { ProviderId } from '../providerPoolTypes/providerPoolTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

/** Removes one saved entry. Environment entries are read-only and cannot be deleted here. */
export async function deleteProviderEntry(provider: ProviderId, id: string): Promise<void> {
  if (!PROVIDER_IDS.includes(provider)) throw new Error('Unknown provider.');
  await syncProviderPools(true);

  const list = providerPoolState.stored[provider];
  if (!list.some((entry) => entry.id === id)) {
    throw new Error('Entry not found. Entries that come from the environment cannot be deleted here.');
  }

  providerPoolState.stored[provider] = list.filter((entry) => entry.id !== id);
  providerPoolState.rings[provider] = { nextIndex: 0, lastUsedSlot: null };
  await persistProviderPools();
}

import { persistProviderPools } from '../persistProviderPools/persistProviderPools.ts';
import {
  getUserPoolRings,
  getUserStoredPools,
  PROVIDER_IDS,
} from '../providerPoolState/providerPoolState.ts';
import type { ProviderId } from '../providerPoolTypes/providerPoolTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

/** Removes one user-saved entry. Environment entries are read-only and cannot be deleted here. */
export async function deleteProviderEntry(provider: ProviderId, id: string, uid?: string): Promise<void> {
  if (!PROVIDER_IDS.includes(provider)) throw new Error('Unknown provider.');
  await syncProviderPools(uid, true);

  const userPools = getUserStoredPools(uid);
  const list = userPools[provider];
  if (!list.some((entry) => entry.id === id)) {
    throw new Error('Entry not found. Entries that come from the environment cannot be deleted here.');
  }

  userPools[provider] = list.filter((entry) => entry.id !== id);
  getUserPoolRings(uid)[provider] = { nextIndex: 0, lastUsedSlot: null };
  await persistProviderPools(uid);
}

import { persistProviderPools } from '../persistProviderPools/persistProviderPools.ts';
import {
  getUserPoolRings,
  getUserStoredPools,
  PROVIDER_IDS,
} from '../providerPoolState/providerPoolState.ts';
import type { ProviderEntry, ProviderEntryInput } from '../providerPoolTypes/providerPoolTypes.ts';
import { readLegacyEnvEntries } from '../readLegacyEnvEntries/readLegacyEnvEntries.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

const MAX_ENTRIES_PER_PROVIDER = 32;
const MAX_FIELD_LENGTH = 4096;

/** Adds or updates a stored entry scoped to the signed-in user. */
export async function saveProviderEntry(input: ProviderEntryInput, uid?: string): Promise<void> {
  if (!PROVIDER_IDS.includes(input.provider)) throw new Error('Unknown provider.');
  await syncProviderPools(uid, true);

  const provider = input.provider;
  const userPools = getUserStoredPools(uid);
  const list = userPools[provider];
  const existing = input.id ? list.find((entry) => entry.id === input.id) : undefined;
  if (input.id && !existing) {
    throw new Error('Entry not found. Entries that come from the environment cannot be edited here.');
  }

  const label = input.label.trim().slice(0, 40);
  if (!label) throw new Error('Label is required.');

  const rawKey = (input.apiKey ?? '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .trim();
  const apiKey = rawKey || existing?.apiKey || '';
  if (provider !== 'mcp' && !apiKey) throw new Error('API key is required.');
  if (apiKey.length > MAX_FIELD_LENGTH) throw new Error('API key is too long.');

  let url: string | undefined;
  let model: string | undefined;
  if (provider !== 'gemini') {
    const rawUrl = (input.url ?? '').trim();
    if (!rawUrl) throw new Error('URL is required.');
    const parsedUrl = validateRouterUrl(rawUrl, `${provider} URL`);
    url = parsedUrl.toString().replace(/\/+$/, '');
    model = (input.model ?? '').trim().slice(0, 128) || undefined;
  }

  const taken = [...readLegacyEnvEntries(provider), ...list].some(
    (entry) => entry.id !== existing?.id && entry.label.toLowerCase() === label.toLowerCase()
  );
  if (taken) throw new Error(`Label "${label}" is already used for this provider.`);
  if (!existing && list.length >= MAX_ENTRIES_PER_PROVIDER) {
    throw new Error(`A provider can hold at most ${MAX_ENTRIES_PER_PROVIDER} entries.`);
  }

  const next: ProviderEntry = {
    id: existing?.id ?? crypto.randomUUID(),
    label,
    apiKey,
    url,
    model,
  };
  userPools[provider] = existing
    ? list.map((entry) => (entry.id === existing.id ? next : entry))
    : [...list, next];
  getUserPoolRings(uid)[provider] = { nextIndex: 0, lastUsedSlot: null };
  await persistProviderPools(uid);
}

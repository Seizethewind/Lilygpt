import type { ProviderEntry, ProviderId } from '../providerPoolTypes/providerPoolTypes.ts';

function readEntries(value: unknown, allowEmptyKey = false): ProviderEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: ProviderEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string' || typeof rec.label !== 'string') continue;
    const rawKey = typeof rec.apiKey === 'string' ? rec.apiKey : '';
    if (!allowEmptyKey && !rawKey.trim()) continue;
    entries.push({
      id: rec.id,
      label: rec.label,
      apiKey: rawKey,
      url: typeof rec.url === 'string' && rec.url ? rec.url : undefined,
      model: typeof rec.model === 'string' && rec.model ? rec.model : undefined,
    });
  }
  return entries;
}

/** Turns whatever came out of KV into a safe, well-typed pool document. Old `modal` data is dropped. */
export function normalizeStoredPools(raw: unknown): Record<ProviderId, ProviderEntry[]> {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    router: readEntries(source.router),
    verifier: readEntries(source.verifier),
    gemini: readEntries(source.gemini),
    mcp: readEntries(source.mcp, true),
  };
}

import type { ProviderEntry, ProviderId } from '../providerPoolTypes/providerPoolTypes.ts';

function splitList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

/**
 * Reads credentials still supplied as plain environment variables (wrangler secrets, .env).
 * They show up as read-only entries so existing deployments keep working.
 */
export function readLegacyEnvEntries(provider: ProviderId): ProviderEntry[] {
  if (provider === 'gemini') {
    return splitList(process.env.GEMINI_API_KEY).map((apiKey, i) => ({
      id: `env-gemini-${i + 1}`,
      label: `env key ${i + 1}`,
      apiKey,
    }));
  }

  if (provider === 'modal') {
    const url = process.env.MODAL_API_URL?.trim();
    if (!url) return [];
    const model = process.env.MODAL_MODEL?.trim() || undefined;
    return splitList(process.env.MODAL_API_KEYS).map((apiKey, i) => ({
      id: `env-modal-${i + 1}`,
      label: `env key ${i + 1}`,
      apiKey,
      url,
      model,
    }));
  }

  const url = process.env.VERIFIER_ROUTER_URL?.trim();
  if (!url) return [];
  const model = process.env.VERIFIER_MODEL?.trim() || undefined;
  return splitList(process.env.VERIFIER_API_KEY).map((apiKey, i) => ({
    id: `env-router-${i + 1}`,
    label: `env key ${i + 1}`,
    apiKey,
    url,
    model,
  }));
}

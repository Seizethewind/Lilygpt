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
 * The verifier pool has no environment variables: configure it in Settings > Server Env.
 */
export function readLegacyEnvEntries(provider: ProviderId): ProviderEntry[] {
  if (provider === 'gemini') {
    return splitList(process.env.GEMINI_API_KEY).map((apiKey, i) => ({
      id: `env-gemini-${i + 1}`,
      label: `env key ${i + 1}`,
      apiKey,
    }));
  }

  if (provider === 'verifier') return [];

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

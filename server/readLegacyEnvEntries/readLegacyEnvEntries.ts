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

  if (provider === 'mcp') {
    const mcpUrl = process.env.MCP_SERVER_URL?.trim();
    if (!mcpUrl) return [];
    const token = process.env.MCP_SERVER_TOKEN?.trim() ?? '';
    return [{ id: 'env-mcp-1', label: 'env mcp 1', apiKey: token, url: mcpUrl }];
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

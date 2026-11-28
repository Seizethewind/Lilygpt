import { loadStoredSecrets } from '../loadStoredSecrets/loadStoredSecrets.ts';

/**
 * Builds the request headers that carry the user's saved secrets to the server.
 * The server prefers these over its own environment variables. Nothing is sent when
 * no secret has been saved, so environment-only deployments behave exactly as before.
 */
export function buildSecretsHeaders(): Record<string, string> {
  const secrets = loadStoredSecrets();
  const hasAny =
    secrets.modalApiUrl ||
    secrets.modalApiKeys.length > 0 ||
    secrets.modalModel ||
    secrets.geminiApiKey ||
    secrets.verifierRouterUrl ||
    secrets.verifierApiKey ||
    secrets.verifierModel;
  if (!hasAny) return {};

  const bytes = new TextEncoder().encode(JSON.stringify(secrets));
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return { 'x-lily-secrets': btoa(binary) };
}

import type { StoredSecrets } from '../agentTypes/agentTypes.ts';
import { createEmptySecrets } from '../createEmptySecrets/createEmptySecrets.ts';

export const SECRETS_STORAGE_KEY = 'lilygpt.secrets.v1';

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function loadStoredSecrets(): StoredSecrets {
  const empty = createEmptySecrets();
  try {
    const raw = window.localStorage.getItem(SECRETS_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Record<keyof StoredSecrets, unknown>>;
    return {
      modalApiUrl: text(parsed.modalApiUrl),
      modalApiKeys: Array.isArray(parsed.modalApiKeys)
        ? parsed.modalApiKeys.map(text).filter((key) => key.length > 0)
        : [],
      modalModel: text(parsed.modalModel),
      geminiApiKey: text(parsed.geminiApiKey),
      verifierRouterUrl: text(parsed.verifierRouterUrl),
      verifierApiKey: text(parsed.verifierApiKey),
      verifierModel: text(parsed.verifierModel),
    };
  } catch {
    return empty;
  }
}

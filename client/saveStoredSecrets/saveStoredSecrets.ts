import type { StoredSecrets } from '../agentTypes/agentTypes.ts';
import { SECRETS_STORAGE_KEY } from '../loadStoredSecrets/loadStoredSecrets.ts';

export function saveStoredSecrets(secrets: StoredSecrets): { ok: boolean; error?: string } {
  try {
    window.localStorage.setItem(SECRETS_STORAGE_KEY, JSON.stringify(secrets));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not save secrets: browser storage is unavailable or full.' };
  }
}

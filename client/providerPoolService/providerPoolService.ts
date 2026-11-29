import { getFirebaseIdToken } from '../getFirebaseIdToken/getFirebaseIdToken.ts';
import type {
  ProviderEntryDraft,
  ProviderId,
  ProviderPoolsData,
} from '../providerPoolTypes/providerPoolTypes.ts';

export async function runProviderPoolRequest(
  op:
    | { mode: 'list' }
    | { mode: 'save'; draft: ProviderEntryDraft }
    | { mode: 'delete'; provider: ProviderId; id: string }
): Promise<ProviderPoolsData> {
  const idToken = await getFirebaseIdToken();
  if (!idToken) {
    throw new Error('Sign in with Google to view or update Server Env.');
  }

  const headers: Record<string, string> = { Authorization: `Bearer ${idToken}` };

  let response: Response;
  if (op.mode === 'list') {
    response = await fetch('/api/env', { headers });
  } else if (op.mode === 'save') {
    headers['Content-Type'] = 'application/json';
    response = await fetch('/api/env', {
      method: 'POST',
      headers,
      body: JSON.stringify(op.draft),
    });
  } else {
    response = await fetch(
      `/api/env/${encodeURIComponent(op.provider)}/${encodeURIComponent(op.id)}`,
      { method: 'DELETE', headers }
    );
  }

  const data = (await response.json().catch(() => ({}))) as {
    pools?: ProviderPoolsData['pools'];
    persistent?: boolean;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Server Env request failed (${response.status}).`);
  }
  return {
    pools: Array.isArray(data.pools) ? data.pools : [],
    persistent: Boolean(data.persistent),
  };
}

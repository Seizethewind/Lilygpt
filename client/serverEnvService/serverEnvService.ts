import type { ServerEnvEntry } from '../agentTypes/agentTypes.ts';
import { getFirebaseIdToken } from '../getFirebaseIdToken/getFirebaseIdToken.ts';

export async function runServerEnvRequest(
  op:
    | { mode: 'list' }
    | { mode: 'set'; name: string; value: string }
    | { mode: 'clear'; name: string }
): Promise<ServerEnvEntry[]> {
  const idToken = await getFirebaseIdToken();
  if (!idToken) {
    throw new Error('Sign in with Google to view or update Server Env.');
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
  };

  let response: Response;
  if (op.mode === 'list') {
    response = await fetch('/api/env', { headers });
  } else if (op.mode === 'set') {
    headers['Content-Type'] = 'application/json';
    response = await fetch('/api/env', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: op.name, value: op.value }),
    });
  } else {
    response = await fetch(`/api/env/${encodeURIComponent(op.name)}`, {
      method: 'DELETE',
      headers,
    });
  }

  const data = (await response.json().catch(() => ({}))) as {
    entries?: ServerEnvEntry[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Server Env request failed (${response.status}).`);
  }
  return Array.isArray(data.entries) ? data.entries : [];
}

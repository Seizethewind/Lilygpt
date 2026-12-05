import { sanitizeLilyAiOverrides, saveLocalLilyAiOverrides } from '../../LilyAi/overrideSanitizer.ts';
import type { LilyAiProfileOverrides } from '../../LilyAi/lilyAiTypes.ts';
import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';

const REQUEST_TIMEOUT_MS = 10000;

export interface LilyAiProfileState {
  overrides: LilyAiProfileOverrides;
  customized: boolean;
}

async function requestLilyAiApi(method: 'GET' | 'POST' | 'DELETE', body?: unknown): Promise<LilyAiProfileState> {
  const authHeaders = await buildFirebaseAuthHeaders();
  const res = await fetch('/api/lilyai/profile', {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const data = (await res.json().catch(() => ({}))) as {
    overrides?: unknown;
    customized?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `LilyAi profile request failed (${res.status}).`);
  }

  const overrides = sanitizeLilyAiOverrides(data.overrides);
  saveLocalLilyAiOverrides(overrides);
  return { overrides, customized: Boolean(data.customized) };
}

export function fetchLilyAiProfile(): Promise<LilyAiProfileState> {
  return requestLilyAiApi('GET');
}

export function saveLilyAiProfileRemote(overrides: LilyAiProfileOverrides): Promise<LilyAiProfileState> {
  return requestLilyAiApi('POST', { overrides: sanitizeLilyAiOverrides(overrides) });
}

export function resetLilyAiProfileRemote(): Promise<LilyAiProfileState> {
  return requestLilyAiApi('DELETE');
}

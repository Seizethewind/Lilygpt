import type { RouterStatusInfo } from '../agentTypes/agentTypes.ts';
import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';

const EMPTY_STATUS: RouterStatusInfo = {
  configured: false,
  urlConfigured: false,
  keyCount: 0,
  nextSlot: 1,
  lastUsedSlot: null,
  model: 'gpt-4o-mini',
};

export async function fetchRouterStatus(): Promise<RouterStatusInfo> {
  try {
    const response = await fetch('/api/router/status', {
      headers: await buildFirebaseAuthHeaders(),
    });
    if (!response.ok) return EMPTY_STATUS;
    return (await response.json()) as RouterStatusInfo;
  } catch {
    return EMPTY_STATUS;
  }
}

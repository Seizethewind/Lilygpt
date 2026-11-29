import type { RouterStatusInfo } from '../agentTypes/agentTypes.ts';
import { buildSecretsHeaders } from '../buildSecretsHeaders/buildSecretsHeaders.ts';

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
    const response = await fetch('/api/router/status', { headers: buildSecretsHeaders() });
    if (!response.ok) return EMPTY_STATUS;
    return (await response.json()) as RouterStatusInfo;
  } catch {
    return EMPTY_STATUS;
  }
}

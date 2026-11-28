import type { VerifierStatusInfo } from '../agentTypes/agentTypes.ts';
import { buildSecretsHeaders } from '../buildSecretsHeaders/buildSecretsHeaders.ts';

export async function fetchVerifierStatus(): Promise<VerifierStatusInfo> {
  const fallback: VerifierStatusInfo = {
    geminiConfigured: false,
    routerConfigured: false,
    routerModel: 'gpt-4o-mini',
  };
  try {
    const response = await fetch('/api/verifier/status', { headers: buildSecretsHeaders() });
    if (!response.ok) return fallback;
    return (await response.json()) as VerifierStatusInfo;
  } catch {
    return fallback;
  }
}

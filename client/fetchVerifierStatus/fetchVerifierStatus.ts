import type { VerifierStatusInfo } from '../agentTypes/agentTypes.ts';

export async function fetchVerifierStatus(): Promise<VerifierStatusInfo> {
  const fallback: VerifierStatusInfo = {
    geminiConfigured: false,
    routerConfigured: false,
    routerModel: 'gpt-4o-mini',
  };
  try {
    const response = await fetch('/api/verifier/status');
    if (!response.ok) return fallback;
    return (await response.json()) as VerifierStatusInfo;
  } catch {
    return fallback;
  }
}

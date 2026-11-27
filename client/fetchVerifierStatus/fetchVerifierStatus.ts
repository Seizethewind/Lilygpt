import type { VerifierStatusInfo } from '../agentTypes/agentTypes.ts';

export async function fetchVerifierStatus(): Promise<VerifierStatusInfo> {
  const response = await fetch('/api/verifier/status');
  if (!response.ok) {
    return {
      geminiConfigured: false,
      routerConfigured: false,
      routerModel: 'gpt-4o-mini',
    };
  }
  return (await response.json()) as VerifierStatusInfo;
}

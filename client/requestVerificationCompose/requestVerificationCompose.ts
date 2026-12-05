import type { TraceStep, VerifierProviderMode } from '../agentTypes/agentTypes.ts';
import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';

export async function requestVerificationCompose(params: {
  prompt: string;
  finalDraft: string;
  traceSteps?: TraceStep[];
  succeeded: boolean;
  attemptsUsed: number;
  maxAttempts: number;
  issues: string[];
  preferredProvider: VerifierProviderMode;
  signal?: AbortSignal;
}): Promise<{ composedMessage: string; provider: string; durationMs: number }> {
  try {
    const response = await fetch('/api/verifier/compose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await buildFirebaseAuthHeaders()) },
      signal: params.signal,
      body: JSON.stringify({
        prompt: params.prompt,
        finalDraft: params.finalDraft,
        toolTrace: (params.traceSteps ?? []).map((s) => ({
          label: s.label,
          detail: s.detail,
          status: s.status,
          ...(s.rawOutput ? { rawOutput: s.rawOutput } : {}),
        })),
        succeeded: params.succeeded,
        attemptsUsed: params.attemptsUsed,
        maxAttempts: params.maxAttempts,
        issues: params.issues,
        preferredProvider: params.preferredProvider,
      }),
    });

    if (response.ok) {
      return (await response.json()) as {
        composedMessage: string;
        provider: string;
        durationMs: number;
      };
    }
  } catch {
    // Fallback below if network or abort occurs cleanly.
  }

  if (params.succeeded) {
    return { composedMessage: params.finalDraft, provider: 'fallback', durationMs: 0 };
  }

  return {
    composedMessage: [
      `### Verification Failed (${params.attemptsUsed}/${params.maxAttempts} attempts)`,
      params.issues.length > 0 ? `Issues: ${params.issues.join('; ')}` : 'Fact-check did not pass.',
      '',
      params.finalDraft,
    ].join('\n'),
    provider: 'fallback',
    durationMs: 0,
  };
}

import type {
  AttachedDocument,
  TraceStep,
  VerificationReport,
  VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';

export async function requestTaskVerification(params: {
  prompt: string;
  localDraft: string;
  traceSteps: TraceStep[];
  documents: AttachedDocument[];
  preferredProvider: VerifierProviderMode;
  attemptNumber?: number;
  maxAttempts?: number;
  signal?: AbortSignal;
}): Promise<VerificationReport> {
  const response = await fetch('/api/verifier/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await buildFirebaseAuthHeaders()) },
    signal: params.signal,
    body: JSON.stringify({
      prompt: params.prompt,
      localDraft: params.localDraft,
      toolTrace: params.traceSteps.map((s) => ({
        label: s.label,
        detail: s.detail,
        status: s.status,
        ...(s.rawOutput ? { rawOutput: s.rawOutput } : {}),
      })),
      documents: params.documents,
      preferredProvider: params.preferredProvider,
      attemptNumber: params.attemptNumber,
      maxAttempts: params.maxAttempts,
    }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    return {
      verdict: 'error',
      provider: params.preferredProvider === 'router' ? 'router' : 'gemini',
      modelUsed: 'unverified',
      hallucinationDetected: false,
      issues: [payload.error || `Verifier HTTP ${response.status}`],
      correctedContent: params.localDraft,
      durationMs: 0,
    };
  }

  return (await response.json()) as VerificationReport;
}

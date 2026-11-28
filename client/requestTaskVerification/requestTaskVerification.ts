import type {
  AttachedDocument,
  TraceStep,
  VerificationReport,
  VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { buildSecretsHeaders } from '../buildSecretsHeaders/buildSecretsHeaders.ts';

export async function requestTaskVerification(params: {
  prompt: string;
  localDraft: string;
  traceSteps: TraceStep[];
  documents: AttachedDocument[];
  preferredProvider: VerifierProviderMode;
}): Promise<VerificationReport> {
  const response = await fetch('/api/verifier/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...buildSecretsHeaders() },
    body: JSON.stringify({
      prompt: params.prompt,
      localDraft: params.localDraft,
      toolTrace: params.traceSteps.map((s) => ({
        label: s.label,
        detail: s.detail,
        status: s.status,
      })),
      documents: params.documents,
      preferredProvider: params.preferredProvider,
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

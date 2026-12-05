import type {
  AgentSession,
  CustomTool,
  EpisodicExample,
  PendingToolProposal,
  TraceStep,
  VerificationReport,
  VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { requestTaskVerification } from '../requestTaskVerification/requestTaskVerification.ts';
import { requestVerificationCompose } from '../requestVerificationCompose/requestVerificationCompose.ts';
import { runLocalAgentTurn } from '../runLocalAgentTurn/runLocalAgentTurn.ts';

interface RetryLoopParams {
  sessionSnapshot: AgentSession;
  assistantMessageId: string;
  promptText: string;
  initialDraft: string;
  initialTrace: TraceStep[];
  initialToolName?: string;
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  verifierMode: VerifierProviderMode;
  maxAttempts: number;
  signal?: AbortSignal;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  generateText: (
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    onToken: (fullText: string) => void
  ) => Promise<string>;
  applyPatch: (patch: {
    content?: string;
    localDraft?: string;
    traceStep?: TraceStep;
    proposal?: PendingToolProposal;
  }) => void;
}

interface RetryLoopResult {
  finalContent: string;
  finalReport: VerificationReport;
  usedToolName?: string;
  abortedOrError: boolean;
  hasPendingProposal: boolean;
}

export async function runVerificationRetryLoop(params: RetryLoopParams): Promise<RetryLoopResult> {
  const verifyStepId = `verify-loop-${Date.now()}`;
  let currentDraft = params.initialDraft;
  let currentTrace = [...params.initialTrace];
  let usedToolName = params.initialToolName;
  let lastReport: VerificationReport | null = null;
  let attemptsUsed = 0;
  let succeeded = false;
  let hadCorrection = false;
  const collectedIssues: string[] = [];

  for (let attempt = 1; attempt <= params.maxAttempts; attempt++) {
    if (params.signal?.aborted) {
      const fallbackReport: VerificationReport = lastReport ?? {
        verdict: 'error', provider: 'gemini', modelUsed: 'aborted',
        hallucinationDetected: false, issues: ['Aborted'], correctedContent: currentDraft, durationMs: 0,
      };
      return { finalContent: currentDraft, finalReport: fallbackReport, usedToolName, abortedOrError: true, hasPendingProposal: false };
    }

    attemptsUsed = attempt;
    params.applyPatch({
      traceStep: {
        id: verifyStepId, type: 'thinking', status: 'running',
        label: `Fact-Check · Attempt ${attempt}/${params.maxAttempts}`,
        detail: `Auditing local draft (${params.verifierMode})...`,
      },
    });

    const report = await requestTaskVerification({
      prompt: params.promptText, localDraft: currentDraft, traceSteps: currentTrace,
      documents: params.sessionSnapshot.documents, preferredProvider: params.verifierMode,
      attemptNumber: attempt, maxAttempts: params.maxAttempts, signal: params.signal,
    });
    lastReport = report;

    if (report.verdict === 'error') {
      params.applyPatch({
        traceStep: {
          id: verifyStepId, type: 'error', status: 'error', durationMs: report.durationMs,
          label: `Fact-Check · ${report.provider}`,
          detail: report.issues[0] || 'Verification unavailable.',
        },
      });
      return { finalContent: currentDraft, finalReport: report, usedToolName, abortedOrError: true, hasPendingProposal: false };
    }

    if (!report.hallucinationDetected) {
      succeeded = true;
      currentDraft = report.correctedContent || currentDraft;
      break;
    }

    hadCorrection = true;
    for (const issue of report.issues) {
      if (!collectedIssues.includes(issue)) collectedIssues.push(issue);
    }

    params.applyPatch({
      traceStep: {
        id: `verify-fail-${attempt}-${Date.now()}`, type: 'error', status: 'error', durationMs: report.durationMs,
        label: `Attempt ${attempt}/${params.maxAttempts} · Needs Fix`,
        detail: report.issues.join('; ') || 'Fact-check flagged inaccuracies.',
      },
    });

    if (attempt < params.maxAttempts && !params.signal?.aborted) {
      const scannedGmail = currentTrace.some((t) => /gmail_scan/i.test(t.label));
      const wantsDelete = /\b(delete|trash|remove|clean\s*up|cleanup|purge)\b/i.test(params.promptText);
      const feedback = [
        `Fact-check failed on attempt ${attempt}/${params.maxAttempts}.`,
        `Issues found: ${report.issues.join('; ') || 'Inaccurate or incomplete response.'}`,
        report.lesson ? `Hint: ${report.lesson}` : '',
        scannedGmail && wantsDelete
          ? 'You already scanned Gmail. Call gmail_trash (for active mail) or gmail_delete_trash (if Trash was requested) via <tool_call> immediately using query and matchedIds instead of listing dozens of items in prose.'
          : '',
        `Your previous draft was:\n${currentDraft}`,
        'Fix every issue using the existing tool results or tools and output a clean, accurate response.',
      ].filter(Boolean).join('\n');

      const retryRes = await runLocalAgentTurn({
        session: params.sessionSnapshot, assistantMessageId: params.assistantMessageId,
        customTools: params.customTools, episodicExamples: params.episodicExamples,
        correctionFeedback: feedback, attemptLabel: `Retry ${attempt + 1}/${params.maxAttempts}`,
        getAccessToken: params.getAccessToken, invalidateToken: params.invalidateToken,
        generateText: params.generateText, onUpdateMessage: params.applyPatch,
      });

      if (retryRes.hasPendingProposal) {
        return {
          finalContent: retryRes.finalDraft, finalReport: lastReport,
          usedToolName: retryRes.usedToolName ?? usedToolName,
          abortedOrError: true, hasPendingProposal: true,
        };
      }
      currentDraft = retryRes.finalDraft || currentDraft;
      currentTrace = [...currentTrace, ...retryRes.traceSteps];
      usedToolName = retryRes.usedToolName ?? usedToolName;
    }
  }

  let finalContent = currentDraft;
  if (!succeeded || hadCorrection) {
    const composed = await requestVerificationCompose({
      prompt: params.promptText, finalDraft: currentDraft, traceSteps: currentTrace, succeeded, attemptsUsed,
      maxAttempts: params.maxAttempts, issues: collectedIssues,
      preferredProvider: params.verifierMode, signal: params.signal,
    });
    finalContent = composed.composedMessage || currentDraft;
  }

  const finalVerdict: VerificationReport['verdict'] = !succeeded ? 'failed' : hadCorrection ? 'corrected' : 'verified';
  const finalReport: VerificationReport = {
    verdict: finalVerdict,
    provider: lastReport?.provider ?? 'gemini',
    modelUsed: lastReport?.modelUsed ?? 'gemini-4-hydrogen',
    hallucinationDetected: hadCorrection,
    issues: collectedIssues,
    correctedContent: finalContent,
    lesson: lastReport?.lesson,
    attemptsUsed,
    maxAttempts: params.maxAttempts,
    durationMs: lastReport?.durationMs ?? 0,
  };

  params.applyPatch({
    content: finalContent,
    traceStep: {
      id: verifyStepId,
      type: succeeded ? 'tool_result' : 'error',
      status: succeeded ? 'completed' : 'error',
      durationMs: finalReport.durationMs,
      label: `Fact-Check · ${finalReport.provider} (${attemptsUsed}/${params.maxAttempts})`,
      detail: succeeded
        ? hadCorrection
          ? `Passed on attempt ${attemptsUsed}/${params.maxAttempts} after fixing ${collectedIssues.length} issue(s).`
          : `Verified accurate on attempt ${attemptsUsed}/${params.maxAttempts}.`
        : `Failed fact-check after ${attemptsUsed}/${params.maxAttempts} attempts.`,
    },
  });

  return { finalContent, finalReport, usedToolName, abortedOrError: false, hasPendingProposal: false };
}

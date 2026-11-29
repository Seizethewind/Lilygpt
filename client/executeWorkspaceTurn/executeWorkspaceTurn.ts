import type {
  AgentSession, ChatMessage, CustomTool, EpisodicExample, PendingToolProposal,
  TraceStep, VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { runLocalAgentTurn } from '../runLocalAgentTurn/runLocalAgentTurn.ts';
import { runVerificationRetryLoop } from '../runVerificationRetryLoop/runVerificationRetryLoop.ts';

export async function executeWorkspaceTurn(params: {
  session: AgentSession;
  text: string;
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  recalledContext?: string;
  recallTrace?: TraceStep | null;
  verifierMode: VerifierProviderMode;
  maxVerificationRetries: number;
  routedVia: 'local' | 'router';
  signal?: AbortSignal;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  generateText: (
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    onToken: (fullText: string) => void
  ) => Promise<string>;
  updateSession: (updater: (session: AgentSession) => AgentSession) => void;
  onAssistantMessageCreated: (messageId: string) => void;
  onSaveEpisodic: (example: EpisodicExample) => void;
}): Promise<void> {
  const now = new Date().toISOString();
  const userMessageId = `msg-user-${Date.now()}`;
  const assistantMessageId = `msg-ai-${Date.now() + 1}`;
  const maxAttempts = Math.min(10, Math.max(1, params.maxVerificationRetries || 10));
  const initialSteps: TraceStep[] = params.recallTrace ? [params.recallTrace] : [];

  const userMsg: ChatMessage = {
    id: userMessageId, role: 'user', content: params.text, createdAt: now, traceSteps: [], sources: [],
  };
  const assistantMsg: ChatMessage = {
    id: assistantMessageId, role: 'assistant', content: '', routedVia: params.routedVia,
    routingReason: 'Text & growable memory', createdAt: now, traceSteps: initialSteps, sources: [], pendingToolProposals: [],
  };
  const sessionSnapshot: AgentSession = {
    ...params.session,
    messages: [...params.session.messages, userMsg, assistantMsg],
  };

  params.updateSession((s) => ({
    ...s,
    title: s.messages.length === 0 ? params.text.slice(0, 42) : s.title,
    updatedAt: now,
    messages: [...s.messages, userMsg, assistantMsg],
  }));
  params.onAssistantMessageCreated(assistantMessageId);

  const applyPatch = (patch: {
    content?: string; localDraft?: string; traceStep?: TraceStep; proposal?: PendingToolProposal;
  }) => {
    params.updateSession((s) => ({
      ...s,
      updatedAt: new Date().toISOString(),
      messages: s.messages.map((m) => {
        if (m.id !== assistantMessageId) return m;
        const nextSteps = patch.traceStep
          ? m.traceSteps.some((t) => t.id === patch.traceStep!.id)
            ? m.traceSteps.map((t) => (t.id === patch.traceStep!.id ? patch.traceStep! : t))
            : [...m.traceSteps, patch.traceStep]
          : m.traceSteps;
        const nextProposals = patch.proposal
          ? [...(m.pendingToolProposals ?? []), patch.proposal]
          : m.pendingToolProposals ?? [];
        return {
          ...m,
          content: patch.content ?? m.content,
          localDraft: patch.localDraft ?? m.localDraft,
          traceSteps: nextSteps,
          pendingToolProposals: nextProposals,
        };
      }),
    }));
  };

  const localResult = await runLocalAgentTurn({
    session: sessionSnapshot, assistantMessageId, customTools: params.customTools,
    episodicExamples: params.episodicExamples, recalledContext: params.recalledContext,
    getAccessToken: params.getAccessToken, invalidateToken: params.invalidateToken,
    generateText: params.generateText, onUpdateMessage: applyPatch,
  });

  if (localResult.hasPendingProposal || params.signal?.aborted) return;

  const outcome = await runVerificationRetryLoop({
    sessionSnapshot,
    assistantMessageId,
    promptText: params.text,
    initialDraft: localResult.finalDraft || 'No response generated.',
    initialTrace: localResult.traceSteps,
    initialToolName: localResult.usedToolName,
    customTools: params.customTools,
    episodicExamples: params.episodicExamples,
    verifierMode: params.verifierMode,
    maxAttempts,
    signal: params.signal,
    getAccessToken: params.getAccessToken,
    invalidateToken: params.invalidateToken,
    generateText: params.generateText,
    applyPatch,
  });

  if (outcome.hasPendingProposal) return;

  params.updateSession((s) => ({
    ...s,
    updatedAt: new Date().toISOString(),
    messages: s.messages.map((m) =>
      m.id === assistantMessageId
        ? { ...m, content: outcome.finalContent, verificationReport: outcome.finalReport }
        : m
    ),
  }));

  if (!outcome.abortedOrError && (outcome.finalReport.verdict !== 'failed' || outcome.finalReport.lesson)) {
    params.onSaveEpisodic({
      id: `ep-${Date.now()}`,
      prompt: params.text,
      toolName: outcome.usedToolName,
      verifiedAnswer: outcome.finalContent.slice(0, 500),
      lesson: outcome.finalReport.lesson || (outcome.finalReport.hallucinationDetected ? outcome.finalReport.issues[0] : undefined),
      wasCorrection: outcome.finalReport.hallucinationDetected,
      createdAt: new Date().toISOString(),
    });
  }
}

import type {
  AgentSession,
  ChatMessage,
  CustomTool,
  EpisodicExample,
  PendingToolProposal,
  TraceStep,
  VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { requestTaskVerification } from '../requestTaskVerification/requestTaskVerification.ts';
import { runLocalAgentTurn } from '../runLocalAgentTurn/runLocalAgentTurn.ts';

export async function executeWorkspaceTurn(params: {
  session: AgentSession;
  text: string;
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  verifierMode: VerifierProviderMode;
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

  const userMsg: ChatMessage = {
    id: userMessageId,
    role: 'user',
    content: params.text,
    createdAt: now,
    traceSteps: [],
    sources: [],
  };

  const assistantMsg: ChatMessage = {
    id: assistantMessageId,
    role: 'assistant',
    content: '',
    createdAt: now,
    traceSteps: [],
    sources: [],
    pendingToolProposals: [],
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

  const localResult = await runLocalAgentTurn({
    session: sessionSnapshot,
    assistantMessageId,
    customTools: params.customTools,
    episodicExamples: params.episodicExamples,
    generateText: params.generateText,
    onUpdateMessage: (patch) => {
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
          const nextProposals: PendingToolProposal[] = patch.proposal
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
    },
  });

  const verifyStepId = `verify-${Date.now()}`;
  const runningVerify: TraceStep = {
    id: verifyStepId,
    type: 'thinking',
    label: 'Correction Verifier Audit',
    detail: 'Checking LilyAigptv0.1.0 output for hallucinations and task drift...',
    status: 'running',
  };

  params.updateSession((s) => ({
    ...s,
    messages: s.messages.map((m) =>
      m.id === assistantMessageId
        ? { ...m, traceSteps: [...m.traceSteps, runningVerify] }
        : m
    ),
  }));

  const report = await requestTaskVerification({
    prompt: params.text,
    localDraft: localResult.finalDraft || 'No response generated.',
    traceSteps: localResult.traceSteps,
    documents: params.session.documents,
    preferredProvider: params.verifierMode,
  });

  const doneVerify: TraceStep = {
    id: verifyStepId,
    type: report.verdict === 'error' ? 'error' : 'tool_result',
    label: `Correction Verifier · ${report.provider}`,
    detail:
      report.verdict === 'corrected'
        ? `Correction applied (${report.issues.join('; ') || 'hallucination fixed'})`
        : report.verdict === 'verified'
          ? 'Local output verified accurate.'
          : report.issues[0] || 'Verification unavailable.',
    status: report.verdict === 'error' ? 'error' : 'completed',
    durationMs: report.durationMs,
  };

  params.updateSession((s) => ({
    ...s,
    updatedAt: new Date().toISOString(),
    messages: s.messages.map((m) => {
      if (m.id !== assistantMessageId) return m;
      const finalText =
        report.verdict === 'corrected' ? report.correctedContent : m.content;
      return {
        ...m,
        content: finalText,
        verificationReport: report,
        traceSteps: m.traceSteps.map((t) => (t.id === verifyStepId ? doneVerify : t)),
      };
    }),
  }));

  if (report.verdict === 'verified' || report.verdict === 'corrected') {
    params.onSaveEpisodic({
      id: `ep-${Date.now()}`,
      prompt: params.text,
      toolName: localResult.usedToolName,
      verifiedAnswer: report.correctedContent,
      createdAt: new Date().toISOString(),
    });
  }
}

import type {
  AgentSession,
  ChatMessage,
  ComputeEngineMode,
  CustomTool,
  EpisodicExample,
  LocalModelState,
  VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { executeWorkspaceTurn } from '../executeWorkspaceTurn/executeWorkspaceTurn.ts';
import { shouldRouteToSpecialist } from '../shouldRouteToSpecialist/shouldRouteToSpecialist.ts';
import { streamAgentReply } from '../streamAgentReply/streamAgentReply.ts';
import { streamRouterReply } from '../streamRouterReply/streamRouterReply.ts';

export async function dispatchWorkspacePrompt(params: {
  engineMode: ComputeEngineMode;
  session: AgentSession;
  text: string;
  webSearchEnabled: boolean;
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  verifierMode: VerifierProviderMode;
  maxVerificationRetries: number;
  modelState: LocalModelState;
  loadModel: () => Promise<boolean>;
  localGenerateText: (
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    onToken: (fullText: string) => void
  ) => Promise<string>;
  abortRef: { current: AbortController | null };
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  updateSession: (updater: (session: AgentSession) => AgentSession) => void;
  onAssistantMessageCreated: (messageId: string) => void;
  onSaveEpisodic: (example: EpisodicExample) => void;
}): Promise<void> {
  const routing = shouldRouteToSpecialist({
    documents: params.session.documents,
    webSearchEnabled: params.webSearchEnabled,
  });

  if (routing.useSpecialist) {
    params.abortRef.current?.abort();
    const controller = new AbortController();
    params.abortRef.current = controller;

    const now = new Date().toISOString();
    const userMessageId = `msg-user-${Date.now()}`;
    const assistantMessageId = `msg-ai-${Date.now() + 1}`;
    // Router takes every specialist turn first; the server falls back to Gemini only when all router keys fail.
    const routedVia = params.verifierMode === 'gemini' ? 'gemini' : 'router';

    const userMsg: ChatMessage = {
      id: userMessageId, role: 'user', content: params.text, createdAt: now, traceSteps: [], sources: [],
    };
    const assistantMsg: ChatMessage = {
      id: assistantMessageId, role: 'assistant', content: '', routedVia,
      routingReason: routing.reason, createdAt: now,
      traceSteps: [{
        id: `route-${Date.now()}`, type: 'thinking',
        label: `Specialist Route · ${routedVia === 'router' ? 'Router' : 'Gemini 4 Hydrogen'}`,
        detail: routing.reason, status: 'completed',
      }],
      sources: [],
      pendingToolProposals: [],
    };

    const historyForRequest = [
      ...params.session.messages.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user' as const, content: params.text },
    ];

    params.updateSession((s) => ({
      ...s,
      title: s.messages.length === 0 ? params.text.slice(0, 42) : s.title,
      updatedAt: now,
      messages: [...s.messages, userMsg, assistantMsg],
    }));
    params.onAssistantMessageCreated(assistantMessageId);

    await streamAgentReply({
      messages: historyForRequest,
      documents: params.session.documents,
      webSearchEnabled: params.webSearchEnabled,
      preferredProvider: params.verifierMode,
      googleAccessToken: params.getAccessToken(),
      signal: controller.signal,
      onTrace: (step) => {
        params.updateSession((s) => ({
          ...s,
          messages: s.messages.map((m) => {
            if (m.id !== assistantMessageId) return m;
            const exists = m.traceSteps.some((t) => t.id === step.id);
            const nextTrace = exists
              ? m.traceSteps.map((t) => (t.id === step.id ? step : t))
              : [...m.traceSteps, step];
            return { ...m, traceSteps: nextTrace };
          }),
        }));
      },
      onDelta: (deltaText) => {
        params.updateSession((s) => ({
          ...s,
          updatedAt: new Date().toISOString(),
          messages: s.messages.map((m) =>
            m.id === assistantMessageId ? { ...m, content: m.content + deltaText } : m
          ),
        }));
      },
      onSources: (sources) => {
        params.updateSession((s) => ({
          ...s,
          messages: s.messages.map((m) => (m.id === assistantMessageId ? { ...m, sources } : m)),
        }));
      },
      onProposal: (proposal) => {
        params.updateSession((s) => ({
          ...s,
          messages: s.messages.map((m) =>
            m.id === assistantMessageId
              ? { ...m, pendingToolProposals: [...(m.pendingToolProposals ?? []), proposal] }
              : m
          ),
        }));
      },
    });
    return;
  }

  let activeGenerator = params.localGenerateText;
  params.abortRef.current?.abort();
  const localController = new AbortController();
  params.abortRef.current = localController;

  if (params.engineMode === 'router') {
    activeGenerator = (msgs, onToken) =>
      streamRouterReply({ messages: msgs, signal: localController.signal, onToken });
  } else if (params.modelState.status !== 'ready') {
    const loaded = await params.loadModel();
    if (!loaded) return;
  }

  await executeWorkspaceTurn({
    session: params.session,
    text: params.text,
    customTools: params.customTools,
    episodicExamples: params.episodicExamples,
    verifierMode: params.verifierMode,
    maxVerificationRetries: params.maxVerificationRetries,
    routedVia: params.engineMode === 'router' ? 'router' : 'local',
    signal: localController.signal,
    getAccessToken: params.getAccessToken,
    invalidateToken: params.invalidateToken,
    generateText: activeGenerator,
    updateSession: params.updateSession,
    onAssistantMessageCreated: params.onAssistantMessageCreated,
    onSaveEpisodic: params.onSaveEpisodic,
  });
}

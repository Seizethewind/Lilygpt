import type {
  AgentSession, ChatMessage, ComputeEngineMode, CustomTool, EpisodicExample, LocalModelState, VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { captureTurnHistory } from '../captureTurnHistory/captureTurnHistory.ts';
import { executeSlashCommand } from '../executeSlashCommand/executeSlashCommand.ts';
import { executeWorkspaceTurn } from '../executeWorkspaceTurn/executeWorkspaceTurn.ts';
import type { WeatherLocationPref } from '../notificationTypes/notificationTypes.ts';
import { isSlashCommandInput } from '../parseSlashCommand/parseSlashCommand.ts';
import { prepareTurnMemoryContext } from '../prepareTurnMemoryContext/prepareTurnMemoryContext.ts';
import { shouldRouteToSpecialist } from '../shouldRouteToSpecialist/shouldRouteToSpecialist.ts';
import { streamAgentReply } from '../streamAgentReply/streamAgentReply.ts';
import { streamRouterReply } from '../streamRouterReply/streamRouterReply.ts';

export async function dispatchWorkspacePrompt(params: {
  engineMode: ComputeEngineMode;
  session: AgentSession;
  text: string;
  webSearchEnabled: boolean;
  jsonOutputMode?: boolean;
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  verifierMode: VerifierProviderMode;
  maxVerificationRetries: number;
  modelState: LocalModelState;
  weatherLocation?: WeatherLocationPref;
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
  onHistoryRecorded?: () => void;
}): Promise<{ assistantMessage?: ChatMessage }> {
  const startedAtMs = Date.now();
  let workingSession = params.session;
  let capturedAssistantId: string | undefined;
  let turnError: string | undefined;

  const trackedUpdate = (updater: (session: AgentSession) => AgentSession) => {
    workingSession = updater(workingSession);
    params.updateSession(updater);
  };
  const trackAssistantId = (id: string) => {
    capturedAssistantId = id;
    params.onAssistantMessageCreated(id);
  };
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

  try {
    const jsonCmdMatch = params.text.trim().match(/^\/json(?:\s+([\s\S]*))?$/i);
    const hasImages = params.session.documents.some((d) => d.mimeType.startsWith('image/'));
    if (isSlashCommandInput(params.text) && !jsonCmdMatch) {
      const slashRes = await executeSlashCommand({
        rawText: params.text, weatherLocation: params.weatherLocation,
        getAccessToken: params.getAccessToken, invalidateToken: params.invalidateToken,
        updateSession: trackedUpdate,
      });
      trackAssistantId(slashRes.assistantMessage.id);
      return slashRes;
    }

    const effectiveText = jsonCmdMatch
      ? (jsonCmdMatch[1] ?? '').trim() || 'Extract structured JSON from the attached image.'
      : params.text;
    const wantsJson =
      Boolean(params.jsonOutputMode) ||
      Boolean(jsonCmdMatch) ||
      (hasImages && /\b(to\s+json|image\s*to\s*json|extract\s+(?:as\s+)?json|convert\s+(?:to\s+)?json|return\s+json)\b/i.test(effectiveText));

    const recalled = await prepareTurnMemoryContext(effectiveText, params.episodicExamples);
    const routing = shouldRouteToSpecialist({
      documents: params.session.documents, webSearchEnabled: params.webSearchEnabled,
      promptText: effectiveText, engineMode: params.engineMode, recentMessages: params.session.messages, isOnline,
    });
    if (routing.useSpecialist) {
      params.abortRef.current?.abort();
      const controller = new AbortController();
      params.abortRef.current = controller;

      const now = new Date().toISOString();
      const userMessageId = `msg-user-${Date.now()}`;
      const assistantMessageId = `msg-ai-${Date.now() + 1}`;
      const routedVia = params.verifierMode === 'gemini' ? 'gemini' : 'router';

      const userMsg: ChatMessage = {
        id: userMessageId, role: 'user', content: params.text, createdAt: now, traceSteps: [], sources: [],
      };
      const initialSteps = [
        ...(recalled.recallTrace ? [recalled.recallTrace] : []),
        {
          id: `route-${Date.now()}`,
          type: 'thinking' as const,
          label: `Specialist Route · ${routedVia === 'router' ? 'Router' : 'Gemini 4 Hydrogen'}`,
          detail: routing.reason,
          status: 'completed' as const,
        },
      ];
      const assistantMsg: ChatMessage = {
        id: assistantMessageId, role: 'assistant', content: '', routedVia,
        routingReason: routing.reason, createdAt: now, traceSteps: initialSteps,
        sources: [], pendingToolProposals: [],
      };

      const historyForRequest = [
        ...params.session.messages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: effectiveText },
      ];

      trackedUpdate((s) => ({
        ...s,
        title: s.messages.length === 0 ? effectiveText.slice(0, 42) : s.title,
        updatedAt: now,
        messages: [...s.messages, userMsg, assistantMsg],
      }));
      trackAssistantId(assistantMessageId);

      await streamAgentReply({
        messages: historyForRequest,
        documents: params.session.documents,
        webSearchEnabled: params.webSearchEnabled,
        responseFormat: wantsJson ? 'json' : 'text',
        preferredProvider: params.verifierMode,
        memoryContext: recalled.memoryContextText,
        googleAccessToken: params.getAccessToken(),
        signal: controller.signal,
        onTrace: (step) => {
          trackedUpdate((s) => ({
            ...s,
            messages: s.messages.map((m) => {
              if (m.id !== assistantMessageId) return m;
              const exists = m.traceSteps.some((t) => t.id === step.id);
              const nextTrace = exists ? m.traceSteps.map((t) => (t.id === step.id ? step : t)) : [...m.traceSteps, step];
              return { ...m, traceSteps: nextTrace };
            }),
          }));
        },
        onDelta: (deltaText) => {
          trackedUpdate((s) => ({
            ...s, updatedAt: new Date().toISOString(),
            messages: s.messages.map((m) => (m.id === assistantMessageId ? { ...m, content: m.content + deltaText } : m)),
          }));
        },
        onSources: (sources) => {
          trackedUpdate((s) => ({ ...s, messages: s.messages.map((m) => (m.id === assistantMessageId ? { ...m, sources } : m)) }));
        },
        onProposal: (proposal) => {
          trackedUpdate((s) => ({
            ...s,
            messages: s.messages.map((m) =>
              m.id === assistantMessageId ? { ...m, pendingToolProposals: [...(m.pendingToolProposals ?? []), proposal] } : m
            ),
          }));
        },
      });
      return { assistantMessage: workingSession.messages.find((m) => m.id === capturedAssistantId) };
    }

    let activeGenerator = params.localGenerateText;
    params.abortRef.current?.abort();
    const localController = new AbortController();
    params.abortRef.current = localController;

    const useRouterHere = params.engineMode === 'router' && isOnline;
    if (useRouterHere) {
      activeGenerator = (msgs, onToken) => streamRouterReply({ messages: msgs, signal: localController.signal, onToken });
    } else if (params.modelState.status !== 'ready') {
      const loaded = await params.loadModel();
      if (!loaded) return {};
    }

    await executeWorkspaceTurn({
      session: params.session, text: params.text, customTools: params.customTools,
      episodicExamples: recalled.mergedEpisodic, recalledContext: recalled.memoryContextText,
      recallTrace: recalled.recallTrace, verifierMode: params.verifierMode,
      maxVerificationRetries: params.maxVerificationRetries, routedVia: useRouterHere ? 'router' : 'local',
      signal: localController.signal, getAccessToken: params.getAccessToken,
      invalidateToken: params.invalidateToken, generateText: activeGenerator,
      updateSession: trackedUpdate, onAssistantMessageCreated: trackAssistantId,
      onSaveEpisodic: params.onSaveEpisodic,
    });
    return { assistantMessage: workingSession.messages.find((m) => m.id === capturedAssistantId) };
  } catch (err) {
    turnError = err instanceof Error ? err.message : 'Agent turn failed.';
    throw err;
  } finally {
    if (isOnline) {
      captureTurnHistory({
        session: workingSession, assistantMessageId: capturedAssistantId, promptText: params.text,
        startedAtMs, webSearchEnabled: params.webSearchEnabled, errorMessage: turnError, onRecorded: params.onHistoryRecorded,
      });
    }
  }
}

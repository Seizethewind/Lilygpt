import type {
  AgentSession,
  ComputeEngineMode,
  CustomTool,
  EpisodicExample,
  LocalModelState,
  VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { executeWorkspaceTurn } from '../executeWorkspaceTurn/executeWorkspaceTurn.ts';
import { streamModalReply } from '../streamModalReply/streamModalReply.ts';

export async function dispatchWorkspacePrompt(params: {
  engineMode: ComputeEngineMode;
  session: AgentSession;
  text: string;
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  verifierMode: VerifierProviderMode;
  modelState: LocalModelState;
  loadModel: () => Promise<boolean>;
  localGenerateText: (
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    onToken: (fullText: string) => void
  ) => Promise<string>;
  modalAbortRef: { current: AbortController | null };
  updateSession: (updater: (session: AgentSession) => AgentSession) => void;
  onAssistantMessageCreated: (messageId: string) => void;
  onSaveEpisodic: (example: EpisodicExample) => void;
}): Promise<void> {
  let activeGenerator = params.localGenerateText;

  if (params.engineMode === 'modal') {
    params.modalAbortRef.current?.abort();
    const controller = new AbortController();
    params.modalAbortRef.current = controller;
    activeGenerator = (msgs, onToken) =>
      streamModalReply({ messages: msgs, signal: controller.signal, onToken });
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
    generateText: activeGenerator,
    updateSession: params.updateSession,
    onAssistantMessageCreated: params.onAssistantMessageCreated,
    onSaveEpisodic: params.onSaveEpisodic,
  });
}

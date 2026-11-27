import type {
  AgentSession,
  ComputeEngineMode,
  ExecutionRuntimeState,
  LocalModelPreset,
  LocalModelPresetId,
  LocalModelState,
  ModalStatusInfo,
  PendingToolProposal,
  ThemePreference,
  VerifierProviderMode,
  VerifierStatusInfo,
} from '../agentTypes/agentTypes.ts';
import { RenderMessageItem } from '../renderMessageItem/renderMessageItem.tsx';
import { RenderModelBar } from '../renderModelBar/renderModelBar.tsx';
import { RenderPromptComposer } from '../renderPromptComposer/renderPromptComposer.tsx';

export function RenderConversationPane(props: {
  session: AgentSession;
  prompt: string;
  webSearchEnabled: boolean;
  isStreaming: boolean;
  engineMode: ComputeEngineMode;
  modalStatus: ModalStatusInfo;
  presets: LocalModelPreset[];
  modelState: LocalModelState;
  runtimeState: ExecutionRuntimeState;
  verifierMode: VerifierProviderMode;
  verifierStatus: VerifierStatusInfo;
  themePreference: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  onChangeEngineMode: (mode: ComputeEngineMode) => void;
  onSelectPreset: (id: LocalModelPresetId) => void;
  onLoadModel: () => void;
  onUnloadModel: () => void;
  onChangeVerifierMode: (mode: VerifierProviderMode) => void;
  onPromptChange: (value: string) => void;
  onToggleWebSearch: () => void;
  onAttachFiles: (files: FileList) => void;
  onRemoveDocument: (id: string) => void;
  onSendPrompt: (overridePrompt?: string) => void;
  onStopStreaming: () => void;
  onInspectTrace: (messageId: string) => void;
  onApproveToolProposal: (
    messageId: string,
    proposal: PendingToolProposal,
    editedCode: string
  ) => void;
  onRejectToolProposal: (messageId: string, proposalId: string) => void;
}) {
  const starters = [
    'Use evaluateMath to calculate (1480 * 0.185) + 275 and explain.',
    'Create a custom JavaScript tool using createTool to parse CSV rows into JSON objects.',
    'Summarize the attached document and extract key action items.',
  ];

  return (
    <div className="flex min-h-0 flex-col justify-between gap-4">
      <RenderModelBar
        engineMode={props.engineMode}
        modalStatus={props.modalStatus}
        presets={props.presets}
        modelState={props.modelState}
        runtimeState={props.runtimeState}
        verifierMode={props.verifierMode}
        verifierStatus={props.verifierStatus}
        themePreference={props.themePreference}
        onChangeTheme={props.onChangeTheme}
        onChangeEngineMode={props.onChangeEngineMode}
        onSelectPreset={props.onSelectPreset}
        onLoadModel={props.onLoadModel}
        onUnloadModel={props.onUnloadModel}
        onChangeVerifierMode={props.onChangeVerifierMode}
      />

      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        {props.session.messages.length === 0 ? (
          <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-500/30 bg-gradient-to-br from-indigo-50/90 via-white to-violet-50/90 dark:from-[#161933] dark:via-[#11131F] dark:to-[#1C1436] p-6 sm:p-8">
            <div className="text-xs font-medium text-indigo-700 dark:text-indigo-300 tabular-nums">
              LilyAigptv0.1.0 · {props.engineMode === 'modal' ? 'Modal Cloud GPU' : 'Local WebGPU'} · IndexedDB Vault
            </div>
            <h1 className="font-editorial mt-2 text-3xl sm:text-4xl font-semibold tracking-tight text-slate-950 dark:text-white">
              Build, inspect, and verify with Lilygpt
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Start right away with rotating Modal GPU keys or local WebGPU weights, persistent
              browser file storage, approval-gated sandbox tools, and automatic Correction AI.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {starters.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => props.onSendPrompt(starter)}
                  className="min-h-[44px] rounded-xl border border-slate-200/90 dark:border-[#2A304D] bg-white/85 dark:bg-[#16192A]/85 p-3.5 text-left text-xs leading-relaxed text-slate-700 dark:text-slate-200 transition-colors hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-white dark:hover:bg-[#1C2036]"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : (
          props.session.messages.map((message, idx) => (
            <RenderMessageItem
              key={message.id}
              message={message}
              isStreaming={props.isStreaming && idx === props.session.messages.length - 1}
              onInspectTrace={props.onInspectTrace}
              onApproveToolProposal={props.onApproveToolProposal}
              onRejectToolProposal={props.onRejectToolProposal}
            />
          ))
        )}
      </div>

      <RenderPromptComposer
        prompt={props.prompt}
        documents={props.session.documents}
        webSearchEnabled={props.webSearchEnabled}
        isStreaming={props.isStreaming}
        onPromptChange={props.onPromptChange}
        onToggleWebSearch={props.onToggleWebSearch}
        onAttachFiles={props.onAttachFiles}
        onRemoveDocument={props.onRemoveDocument}
        onSubmit={() => props.onSendPrompt()}
        onStop={props.onStopStreaming}
      />
    </div>
  );
}

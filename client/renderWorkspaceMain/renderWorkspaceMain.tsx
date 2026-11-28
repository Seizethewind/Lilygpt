import type {
  AgentSession,
  ChatMessage,
  ComputeEngineMode,
  CustomTool,
  ExecutionRuntimeState,
  LocalModelPreset,
  LocalModelPresetId,
  LocalModelState,
  ModalStatusInfo,
  PendingToolProposal,
  StoredSecrets,
  StorageVaultStats,
  ThemePreference,
  VerifierProviderMode,
  VerifierStatusInfo,
  VirtualFileEntry,
  WorkspaceTab,
} from '../agentTypes/agentTypes.ts';
import { RenderConversationPane } from '../renderConversationPane/renderConversationPane.tsx';
import { RenderDocumentsView } from '../renderDocumentsView/renderDocumentsView.tsx';
import { RenderErrorBanner } from '../renderErrorBanner/renderErrorBanner.tsx';
import { RenderSettingsView } from '../renderSettingsView/renderSettingsView.tsx';
import { RenderToolsView } from '../renderToolsView/renderToolsView.tsx';
import { RenderTracePanel } from '../renderTracePanel/renderTracePanel.tsx';

export function RenderWorkspaceMain(props: {
  activeTab: WorkspaceTab;
  activeSession: AgentSession;
  inspectedMessage: ChatMessage | null;
  errorMessage: string | null;
  customTools: CustomTool[];
  virtualFiles: VirtualFileEntry[];
  runtimeState: ExecutionRuntimeState;
  prompt: string;
  webSearchEnabled: boolean;
  isStreaming: boolean;
  engineMode: ComputeEngineMode;
  modalStatus: ModalStatusInfo;
  vaultStats: StorageVaultStats;
  presets: LocalModelPreset[];
  modelState: LocalModelState;
  verifierMode: VerifierProviderMode;
  verifierStatus: VerifierStatusInfo;
  themePreference: ThemePreference;
  secrets: StoredSecrets;
  onSaveSecrets: (secrets: StoredSecrets) => void;
  onClearSecrets: () => void;
  onDismissError: () => void;
  onToggleTool: (id: string) => void;
  onDeleteTool: (id: string) => void;
  onSaveNewTool: (tool: CustomTool) => void;
  onVirtualFilesUpdated: (files: VirtualFileEntry[]) => void;
  onAttachFiles: (files: FileList) => void;
  onRemoveDocument: (id: string) => void;
  onClearVault: () => void;
  onChangeEngineMode: (mode: ComputeEngineMode) => void;
  onSelectPreset: (id: LocalModelPresetId) => void;
  onLoadModel: () => void;
  onUnloadModel: () => void;
  onChangeVerifierMode: (mode: VerifierProviderMode) => void;
  onChangeTheme: (theme: ThemePreference) => void;
  onPromptChange: (value: string) => void;
  onToggleWebSearch: () => void;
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
  return (
    <main className="flex-1 overflow-y-auto pb-20 md:pb-0">
      <RenderErrorBanner message={props.errorMessage} onDismiss={props.onDismissError} />

      {props.activeTab === 'settings' && (
        <RenderSettingsView
          secrets={props.secrets}
          modalStatus={props.modalStatus}
          verifierStatus={props.verifierStatus}
          themePreference={props.themePreference}
          onChangeTheme={props.onChangeTheme}
          onSaveSecrets={props.onSaveSecrets}
          onClearSecrets={props.onClearSecrets}
        />
      )}

      {props.activeTab === 'tools' && (
        <RenderToolsView
          customTools={props.customTools}
          runtimeState={props.runtimeState}
          virtualFiles={props.virtualFiles}
          onToggleTool={props.onToggleTool}
          onDeleteTool={props.onDeleteTool}
          onSaveNewTool={props.onSaveNewTool}
          onVirtualFilesUpdated={props.onVirtualFilesUpdated}
        />
      )}

      {props.activeTab === 'documents' && (
        <RenderDocumentsView
          documents={props.activeSession.documents}
          vaultStats={props.vaultStats}
          onAttachFiles={props.onAttachFiles}
          onRemoveDocument={props.onRemoveDocument}
          onClearVault={props.onClearVault}
        />
      )}

      {props.activeTab === 'trace' && (
        <div className="mx-auto h-full max-w-4xl p-4 sm:p-6">
          <RenderTracePanel
            steps={props.inspectedMessage?.traceSteps ?? []}
            sources={props.inspectedMessage?.sources ?? []}
            title={props.activeSession.title}
          />
        </div>
      )}

      {props.activeTab === 'workspace' && (
        <div className="mx-auto grid h-full max-w-6xl gap-6 p-4 sm:p-6 lg:grid-cols-[1fr_340px]">
          <RenderConversationPane
            session={props.activeSession}
            prompt={props.prompt}
            webSearchEnabled={props.webSearchEnabled}
            isStreaming={props.isStreaming}
            engineMode={props.engineMode}
            modalStatus={props.modalStatus}
            presets={props.presets}
            modelState={props.modelState}
            runtimeState={props.runtimeState}
            verifierMode={props.verifierMode}
            verifierStatus={props.verifierStatus}
            themePreference={props.themePreference}
            onChangeEngineMode={props.onChangeEngineMode}
            onSelectPreset={props.onSelectPreset}
            onLoadModel={props.onLoadModel}
            onUnloadModel={props.onUnloadModel}
            onChangeVerifierMode={props.onChangeVerifierMode}
            onChangeTheme={props.onChangeTheme}
            onPromptChange={props.onPromptChange}
            onToggleWebSearch={props.onToggleWebSearch}
            onAttachFiles={props.onAttachFiles}
            onRemoveDocument={props.onRemoveDocument}
            onSendPrompt={props.onSendPrompt}
            onStopStreaming={props.onStopStreaming}
            onInspectTrace={props.onInspectTrace}
            onApproveToolProposal={props.onApproveToolProposal}
            onRejectToolProposal={props.onRejectToolProposal}
          />

          <div className="hidden lg:block min-h-0">
            <RenderTracePanel
              steps={props.inspectedMessage?.traceSteps ?? []}
              sources={props.inspectedMessage?.sources ?? []}
              title={props.activeSession.title}
            />
          </div>
        </div>
      )}
    </main>
  );
}

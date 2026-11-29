import type {
  AgentSession,
  ComputeEngineMode,
  CustomTool,
  ExecutionRuntimeState,
  GoogleAccountState,
  LocalModelPreset,
  LocalModelPresetId,
  LocalModelState,
  PendingToolProposal,
  RouterStatusInfo,
  StorageVaultStats,
  ThemePreference,
  VerifierProviderMode,
  VerifierStatusInfo,
  VirtualFileEntry,
  WorkspaceBackupBundle,
  WorkspaceConfirmRequest,
  WorkspaceTab,
} from '../agentTypes/agentTypes.ts';
import type { SupabaseSyncStatus } from '../historyTypes/historyTypes.ts';
import { RenderConversationPane } from '../renderConversationPane/renderConversationPane.tsx';
import { RenderDocumentsView } from '../renderDocumentsView/renderDocumentsView.tsx';
import { RenderErrorBanner } from '../renderErrorBanner/renderErrorBanner.tsx';
import { RenderHistoryView } from '../renderHistoryView/renderHistoryView.tsx';
import { RenderSettingsView } from '../renderSettingsView/renderSettingsView.tsx';
import { RenderToolsView } from '../renderToolsView/renderToolsView.tsx';

export function RenderWorkspaceMain(props: {
  activeTab: WorkspaceTab;
  activeSession: AgentSession;
  errorMessage: string | null;
  customTools: CustomTool[];
  virtualFiles: VirtualFileEntry[];
  runtimeState: ExecutionRuntimeState;
  prompt: string;
  webSearchEnabled: boolean;
  isStreaming: boolean;
  engineMode: ComputeEngineMode;
  routerStatus: RouterStatusInfo;
  vaultStats: StorageVaultStats;
  presets: LocalModelPreset[];
  modelState: LocalModelState;
  verifierMode: VerifierProviderMode;
  verifierStatus: VerifierStatusInfo;
  maxVerificationRetries: number;
  episodicMemoryCount: number;
  themePreference: ThemePreference;
  googleAccount: GoogleAccountState;
  supabaseSyncStatus: SupabaseSyncStatus;
  onSyncSupabase: () => Promise<void>;
  onResumeHistoryChat: (sessionId: string) => void;
  onFollowUpHistoryPrompt: (text: string) => void;
  onStartNewChat: () => void;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onGoogleSignIn: () => Promise<string | null>;
  onGoogleSignOut: () => Promise<void>;
  onToggleAlerts: (enabled: boolean) => void;
  buildBackupBundle: () => WorkspaceBackupBundle;
  onApplyBackupBundle: (bundle: WorkspaceBackupBundle) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotifyResult: (kind: 'Complete' | 'Failed', title: string, detail: string) => void;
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
  onChangeMaxRetries: (retries: number) => void;
  onClearEpisodicMemory: () => void;
  onChangeTheme: (theme: ThemePreference) => void;
  onRefreshBackendStatus: () => Promise<void>;
  onPromptChange: (value: string) => void;
  onToggleWebSearch: () => void;
  onSendPrompt: (overridePrompt?: string) => void;
  onStopStreaming: () => void;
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
          routerStatus={props.routerStatus}
          verifierStatus={props.verifierStatus}
          themePreference={props.themePreference}
          engineMode={props.engineMode}
          presets={props.presets}
          modelState={props.modelState}
          verifierMode={props.verifierMode}
          maxVerificationRetries={props.maxVerificationRetries}
          episodicMemoryCount={props.episodicMemoryCount}
          googleAccount={props.googleAccount}
          vaultStats={props.vaultStats}
          supabaseSyncStatus={props.supabaseSyncStatus}
          onChangeTheme={props.onChangeTheme}
          onChangeEngineMode={props.onChangeEngineMode}
          onSelectPreset={props.onSelectPreset}
          onLoadModel={props.onLoadModel}
          onUnloadModel={props.onUnloadModel}
          onChangeVerifierMode={props.onChangeVerifierMode}
          onChangeMaxRetries={props.onChangeMaxRetries}
          onClearEpisodicMemory={props.onClearEpisodicMemory}
          onRefreshStatus={props.onRefreshBackendStatus}
          onGoogleSignIn={() => { props.onGoogleSignIn(); }}
          onGoogleSignOut={() => { props.onGoogleSignOut(); }}
          onToggleAlerts={props.onToggleAlerts}
          onExportBackup={props.onExportBackup}
          onImportBackup={props.onImportBackup}
          onRequestConfirm={props.onRequestConfirm}
        />
      )}

      {props.activeTab === 'history' && (
        <RenderHistoryView
          syncStatus={props.supabaseSyncStatus}
          onSyncNow={props.onSyncSupabase}
          onResumeChat={props.onResumeHistoryChat}
          onFollowUpPrompt={props.onFollowUpHistoryPrompt}
          onStartNewChat={props.onStartNewChat}
        />
      )}

      {props.activeTab === 'tools' && (
        <RenderToolsView
          customTools={props.customTools}
          runtimeState={props.runtimeState}
          virtualFiles={props.virtualFiles}
          googleAccount={props.googleAccount}
          getAccessToken={props.getAccessToken}
          invalidateToken={props.invalidateToken}
          onGoogleSignIn={props.onGoogleSignIn}
          onRequestConfirm={props.onRequestConfirm}
          onNotifyResult={props.onNotifyResult}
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
          googleAccount={props.googleAccount}
          getAccessToken={props.getAccessToken}
          invalidateToken={props.invalidateToken}
          onGoogleSignIn={props.onGoogleSignIn}
          buildBackupBundle={props.buildBackupBundle}
          onApplyBackupBundle={props.onApplyBackupBundle}
          onExportBackup={props.onExportBackup}
          onImportBackup={props.onImportBackup}
          onRequestConfirm={props.onRequestConfirm}
          onNotifyResult={props.onNotifyResult}
          onAttachFiles={props.onAttachFiles}
          onRemoveDocument={props.onRemoveDocument}
          onClearVault={props.onClearVault}
        />
      )}

      {props.activeTab === 'workspace' && (
        <div className="h-full p-3 sm:p-6">
          <RenderConversationPane
            session={props.activeSession}
            prompt={props.prompt}
            webSearchEnabled={props.webSearchEnabled}
            isStreaming={props.isStreaming}
            onPromptChange={props.onPromptChange}
            onToggleWebSearch={props.onToggleWebSearch}
            onAttachFiles={props.onAttachFiles}
            onRemoveDocument={props.onRemoveDocument}
            onSendPrompt={props.onSendPrompt}
            onStopStreaming={props.onStopStreaming}
            onApproveToolProposal={props.onApproveToolProposal}
            onRejectToolProposal={props.onRejectToolProposal}
          />
        </div>
      )}
    </main>
  );
}

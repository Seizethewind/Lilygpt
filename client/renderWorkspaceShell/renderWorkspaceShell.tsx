import { useRef, useState } from 'react';
import type { AgentSession, ComputeEngineMode, ExecutionRuntimeState, StoredSecrets, VerifierProviderMode, WorkspaceTab } from '../agentTypes/agentTypes.ts';
import { createEmptySecrets } from '../createEmptySecrets/createEmptySecrets.ts';
import { loadStoredSecrets } from '../loadStoredSecrets/loadStoredSecrets.ts';
import { saveStoredSecrets } from '../saveStoredSecrets/saveStoredSecrets.ts';
import { approveToolProposal } from '../approveToolProposal/approveToolProposal.ts';
import { attachFilesToSession } from '../attachFilesToSession/attachFilesToSession.ts';
import { createEmptySession } from '../createEmptySession/createEmptySession.ts';
import { detectExecutionRuntime } from '../detectExecutionRuntime/detectExecutionRuntime.ts';
import { dispatchWorkspacePrompt } from '../dispatchWorkspacePrompt/dispatchWorkspacePrompt.ts';
import { rejectToolProposal } from '../rejectToolProposal/rejectToolProposal.ts';
import { removeSessionFromList } from '../removeSessionFromList/removeSessionFromList.ts';
import { RenderMobileBottomBar } from '../renderMobileBottomBar/renderMobileBottomBar.tsx';
import { RenderSessionSidebar } from '../renderSessionSidebar/renderSessionSidebar.tsx';
import { RenderTopBar } from '../renderTopBar/renderTopBar.tsx';
import { RenderWorkspaceMain } from '../renderWorkspaceMain/renderWorkspaceMain.tsx';
import { useLocalModelState } from '../useLocalModelState/useLocalModelState.ts';
import { useThemeMode } from '../useThemeMode/useThemeMode.ts';
import { useWorkspacePersistence } from '../useWorkspacePersistence/useWorkspacePersistence.ts';

export function RenderWorkspaceShell() {
  const { themePreference, setThemePreference } = useThemeMode();
  const { presets, modelState, loadModel, selectPreset, unloadModel, abortGeneration, generateText } = useLocalModelState();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const {
    sessions, setSessions, customTools, setCustomTools, episodicExamples, setEpisodicExamples,
    virtualFiles, setVirtualFiles, vaultStats, verifierStatus, modalStatus, refreshModalStatus, refreshBackendStatus, clearFileVault,
  } = useWorkspacePersistence(setErrorMessage);
  const [secrets, setSecrets] = useState<StoredSecrets>(loadStoredSecrets);

  const handleSaveSecrets = (next: StoredSecrets) => {
    const result = saveStoredSecrets(next);
    if (!result.ok) {
      setErrorMessage(result.error ?? 'Could not save secrets.');
      return;
    }
    setSecrets(next);
    void refreshBackendStatus();
  };
  const [engineMode, setEngineMode] = useState<ComputeEngineMode>('modal');
  const modalAbortRef = useRef<AbortController | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => sessions[0].id);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workspace');
  const [prompt, setPrompt] = useState('');
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [inspectedMessageId, setInspectedMessageId] = useState<string | null>(null);
  const [verifierMode, setVerifierMode] = useState<VerifierProviderMode>('auto');
  const [runtimeState] = useState<ExecutionRuntimeState>(detectExecutionRuntime);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  const mutateActiveSession = (updater: (session: AgentSession) => AgentSession) => {
    setSessions((prev) => prev.map((s) => (s.id === activeSession.id ? updater(s) : s)));
  };

  const handleAttachFiles = async (files: FileList) => {
    setErrorMessage(null);
    const { attached, errors } = await attachFilesToSession(files);
    if (attached.length > 0) {
      mutateActiveSession((s) => ({ ...s, updatedAt: new Date().toISOString(), documents: [...s.documents, ...attached] }));
    }
    if (errors.length > 0) setErrorMessage(errors.join(' '));
  };

  const handleSendPrompt = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || isStreaming) return;
    setErrorMessage(null);
    if (!overridePrompt) setPrompt('');
    setIsStreaming(true);
    try {
      await dispatchWorkspacePrompt({
        engineMode,
        session: activeSession,
        text,
        customTools,
        episodicExamples,
        verifierMode,
        modelState,
        loadModel,
        localGenerateText: generateText,
        modalAbortRef,
        updateSession: mutateActiveSession,
        onAssistantMessageCreated: setInspectedMessageId,
        onSaveEpisodic: (example) => setEpisodicExamples((prev) => [...prev, example]),
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Agent turn failed.');
    } finally {
      setIsStreaming(false);
      if (engineMode === 'modal') refreshModalStatus();
    }
  };

  const assistantMessages = activeSession.messages.filter((m) => m.role === 'assistant');
  const inspectedMessage =
    assistantMessages.find((m) => m.id === inspectedMessageId) ??
    assistantMessages[assistantMessages.length - 1] ??
    null;
  const toolCount = 3 + customTools.length;
  const documentCount = activeSession.documents.length;
  const traceCount = inspectedMessage?.traceSteps.length ?? 0;

  return (
    <div className="flex h-dvh flex-col bg-[#F8FAFC] dark:bg-[#09090F] text-slate-900 dark:text-slate-100 figma-canvas-glow">
      <RenderTopBar
        activeTab={activeTab}
        toolCount={toolCount}
        documentCount={documentCount}
        traceCount={traceCount}
        onSelectTab={setActiveTab}
        onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
        onCreateSession={() => {
          const fresh = createEmptySession();
          setSessions((prev) => [fresh, ...prev]);
          setActiveSessionId(fresh.id);
          setActiveTab('workspace');
        }}
      />
      <div className="flex flex-1 overflow-hidden">
        <RenderSessionSidebar
          sessions={sessions}
          activeSessionId={activeSession.id}
          isOpenMobile={isSidebarOpen}
          themePreference={themePreference}
          onChangeTheme={setThemePreference}
          onCloseMobile={() => setIsSidebarOpen(false)}
          onSelectSession={(id) => { setActiveSessionId(id); setInspectedMessageId(null); }}
          onRenameSession={(id, title) => setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s)))}
          onDeleteSession={(id) => {
            const { nextSessions, nextActiveId } = removeSessionFromList(sessions, id, activeSession.id);
            setSessions(nextSessions);
            setActiveSessionId(nextActiveId);
          }}
        />
        <RenderWorkspaceMain
          activeTab={activeTab}
          activeSession={activeSession}
          inspectedMessage={inspectedMessage}
          errorMessage={errorMessage}
          customTools={customTools}
          virtualFiles={virtualFiles}
          runtimeState={runtimeState}
          prompt={prompt}
          webSearchEnabled={webSearchEnabled}
          isStreaming={isStreaming}
          engineMode={engineMode}
          modalStatus={modalStatus}
          vaultStats={vaultStats}
          presets={presets}
          modelState={modelState}
          verifierMode={verifierMode}
          verifierStatus={verifierStatus}
          themePreference={themePreference}
          secrets={secrets}
          onSaveSecrets={handleSaveSecrets}
          onClearSecrets={() => handleSaveSecrets(createEmptySecrets())}
          onDismissError={() => setErrorMessage(null)}
          onToggleTool={(id) => setCustomTools((prev) => prev.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)))}
          onDeleteTool={(id) => setCustomTools((prev) => prev.filter((t) => t.id !== id))}
          onSaveNewTool={(tool) => setCustomTools((prev) => [...prev, tool])}
          onVirtualFilesUpdated={setVirtualFiles}
          onAttachFiles={handleAttachFiles}
          onRemoveDocument={(docId) => mutateActiveSession((s) => ({ ...s, documents: s.documents.filter((d) => d.id !== docId) }))}
          onClearVault={() => { clearFileVault(); }}
          onChangeEngineMode={setEngineMode}
          onSelectPreset={selectPreset}
          onLoadModel={() => loadModel()}
          onUnloadModel={unloadModel}
          onChangeVerifierMode={setVerifierMode}
          onChangeTheme={setThemePreference}
          onPromptChange={setPrompt}
          onToggleWebSearch={() => setWebSearchEnabled((v) => !v)}
          onSendPrompt={handleSendPrompt}
          onStopStreaming={() => {
            if (engineMode === 'modal') modalAbortRef.current?.abort();
            else abortGeneration();
          }}
          onInspectTrace={(msgId) => { setInspectedMessageId(msgId); setActiveTab('trace'); }}
          onApproveToolProposal={(msgId, prop, code) =>
            approveToolProposal({
              messageId: msgId,
              proposal: prop,
              editedCode: code,
              onSaveTool: (tool) => setCustomTools((prev) => [...prev.filter((t) => t.name !== tool.name), tool]),
              onVirtualFilesUpdated: setVirtualFiles,
              updateSession: mutateActiveSession,
            }).catch((err) => setErrorMessage(err instanceof Error ? err.message : 'Sandboxed tool failed.'))
          }
          onRejectToolProposal={(msgId, propId) =>
            mutateActiveSession((s) => rejectToolProposal(s, msgId, propId))
          }
        />
      </div>
      <RenderMobileBottomBar
        activeTab={activeTab}
        toolCount={toolCount}
        documentCount={documentCount}
        traceCount={traceCount}
        onSelectTab={setActiveTab}
      />
    </div>
  );
}

import { useRef, useState } from 'react';
import type { AgentSession, ComputeEngineMode, ExecutionRuntimeState, VerifierProviderMode, WorkspaceTab } from '../agentTypes/agentTypes.ts';
import { approveToolProposal } from '../approveToolProposal/approveToolProposal.ts';
import { attachFilesToSession } from '../attachFilesToSession/attachFilesToSession.ts';
import { createEmptySession } from '../createEmptySession/createEmptySession.ts';
import { detectExecutionRuntime } from '../detectExecutionRuntime/detectExecutionRuntime.ts';
import { dispatchWorkspacePrompt } from '../dispatchWorkspacePrompt/dispatchWorkspacePrompt.ts';
import { manageLocalAccountPrefs } from '../localAccountPrefs/localAccountPrefs.ts';
import { rejectToolProposal } from '../rejectToolProposal/rejectToolProposal.ts';
import { removeSessionFromList } from '../removeSessionFromList/removeSessionFromList.ts';
import { RenderAuthGate } from '../renderAuthGate/renderAuthGate.tsx';
import { RenderConfirmModal } from '../renderConfirmModal/renderConfirmModal.tsx';
import { RenderMobileBottomBar } from '../renderMobileBottomBar/renderMobileBottomBar.tsx';
import { RenderSessionSidebar } from '../renderSessionSidebar/renderSessionSidebar.tsx';
import { RenderTopBar } from '../renderTopBar/renderTopBar.tsx';
import { RenderWorkspaceMain } from '../renderWorkspaceMain/renderWorkspaceMain.tsx';
import { appendEpisodicExample } from '../saveEpisodicMemory/saveEpisodicMemory.ts';
import { useLocalModelState } from '../useLocalModelState/useLocalModelState.ts';
import { useSupabaseSync } from '../useSupabaseSync/useSupabaseSync.ts';
import { useThemeMode } from '../useThemeMode/useThemeMode.ts';
import { useWorkspaceIntegrations } from '../useWorkspaceIntegrations/useWorkspaceIntegrations.ts';
import { useWorkspacePersistence } from '../useWorkspacePersistence/useWorkspacePersistence.ts';

export function RenderWorkspaceShell() {
  const { themePreference, setThemePreference } = useThemeMode();
  const { presets, modelState, loadModel, selectPreset, unloadModel, abortGeneration, generateText } = useLocalModelState();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const {
    sessions, setSessions, customTools, setCustomTools, episodicExamples, setEpisodicExamples,
    virtualFiles, setVirtualFiles, vaultStats, verifierStatus, routerStatus, refreshRouterStatus, refreshBackendStatus, clearFileVault,
  } = useWorkspacePersistence(setErrorMessage);
  const [engineMode, setEngineMode] = useState<ComputeEngineMode>('router');
  const abortRef = useRef<AbortController | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => sessions[0].id);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workspace');
  const [prompt, setPrompt] = useState('');
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [verifierMode, setVerifierMode] = useState<VerifierProviderMode>(() => manageLocalAccountPrefs({ mode: 'read' }).verifierMode);
  const [maxVerificationRetries, setMaxVerificationRetries] = useState<number>(() => manageLocalAccountPrefs({ mode: 'read' }).maxVerificationRetries);
  const [runtimeState] = useState<ExecutionRuntimeState>(detectExecutionRuntime);

  const integrations = useWorkspaceIntegrations({
    sessions, customTools, episodicExamples, virtualFiles,
    setSessions, setCustomTools, setEpisodicExamples, setVirtualFiles, setActiveSessionId, onError: setErrorMessage,
  });

  const acct = integrations.googleAuth.account;
  const isAuthorized = acct.isSignedIn && acct.hasToken && acct.ageVerified13Plus && !acct.underAgeBlocked;
  const supabase = useSupabaseSync({
    isAuthorized, userEmail: acct.userEmail, sessions, episodicExamples, setSessions,
  });

  if (!isAuthorized) {
    return (
      <RenderAuthGate
        account={acct} isSyncingProfile={integrations.isSyncingProfile}
        onAuthenticate={integrations.handleAuthGateSubmit} onSubmitFallbackDob={integrations.handleFallbackDobSubmit}
        onSignOut={() => { integrations.googleAuth.signOutGoogle(); }}
      />
    );
  }

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  const mutateActiveSession = (updater: (session: AgentSession) => AgentSession) => {
    setSessions((prev) => prev.map((s) => (s.id === activeSession.id ? updater(s) : s)));
  };
  const createFreshSession = () => {
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setActiveTab('workspace');
  };
  const handleAttachFiles = async (files: FileList) => {
    setErrorMessage(null);
    const { attached, errors } = await attachFilesToSession(files);
    if (attached.length > 0) mutateActiveSession((s) => ({ ...s, updatedAt: new Date().toISOString(), documents: [...s.documents, ...attached] }));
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
        engineMode, session: activeSession, text, webSearchEnabled, customTools, episodicExamples,
        verifierMode, maxVerificationRetries, modelState, loadModel, localGenerateText: generateText,
        abortRef, getAccessToken: integrations.googleAuth.getAccessToken,
        invalidateToken: integrations.googleAuth.invalidateToken, updateSession: mutateActiveSession,
        onAssistantMessageCreated: () => {},
        onSaveEpisodic: (example) => setEpisodicExamples((prev) => appendEpisodicExample(prev, example)),
        onHistoryRecorded: () => { supabase.refreshStatus(); },
      });
      integrations.notifyTaskStatus('Complete', text.slice(0, 48), 'Workspace task completed.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent turn failed.';
      setErrorMessage(msg);
      integrations.notifyTaskStatus('Failed', text.slice(0, 48), msg);
    } finally {
      setIsStreaming(false);
      if (engineMode === 'router') refreshRouterStatus();
    }
  };

  return (
    <div className="flex h-dvh flex-col bg-[#F8FAFC] dark:bg-[#09090F] text-slate-900 dark:text-slate-100 figma-canvas-glow">
      <RenderTopBar
        activeTab={activeTab} toolCount={5 + customTools.length} documentCount={activeSession.documents.length}
        onSelectTab={setActiveTab} onToggleSidebar={() => setIsSidebarOpen((v) => !v)} onCreateSession={createFreshSession}
      />
      <div className="flex flex-1 overflow-hidden">
        <RenderSessionSidebar
          sessions={sessions} activeSessionId={activeSession.id} isOpenMobile={isSidebarOpen}
          onCloseMobile={() => setIsSidebarOpen(false)}
          onSelectSession={(id) => { setActiveSessionId(id); setActiveTab('workspace'); }}
          onRenameSession={(id, title) => {
            setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s)));
            supabase.renameSessionInCloud(id, title);
          }}
          onDeleteSession={(id) => {
            const { nextSessions, nextActiveId } = removeSessionFromList(sessions, id, activeSession.id);
            setSessions(nextSessions);
            setActiveSessionId(nextActiveId);
            supabase.deleteSessionInCloud(id);
          }}
        />
        <RenderWorkspaceMain
          activeTab={activeTab} activeSession={activeSession} errorMessage={errorMessage}
          customTools={customTools} virtualFiles={virtualFiles} runtimeState={runtimeState}
          prompt={prompt} webSearchEnabled={webSearchEnabled} isStreaming={isStreaming}
          engineMode={engineMode} routerStatus={routerStatus} vaultStats={vaultStats}
          presets={presets} modelState={modelState} verifierMode={verifierMode}
          verifierStatus={verifierStatus} maxVerificationRetries={maxVerificationRetries}
          episodicMemoryCount={episodicExamples.length} themePreference={themePreference}
          googleAccount={acct} supabaseSyncStatus={supabase.syncStatus}
          onSyncSupabase={supabase.syncNow}
          onResumeHistoryChat={(id) => { setActiveSessionId(id); setActiveTab('workspace'); }}
          onFollowUpHistoryPrompt={(text) => { setPrompt(text); setActiveTab('workspace'); }}
          onStartNewChat={createFreshSession}
          getAccessToken={integrations.googleAuth.getAccessToken} invalidateToken={integrations.googleAuth.invalidateToken}
          onGoogleSignIn={integrations.googleAuth.signIn} onGoogleSignOut={integrations.googleAuth.signOutGoogle}
          onToggleAlerts={integrations.googleAuth.setAlertsEnabled} buildBackupBundle={integrations.buildBackupBundle}
          onApplyBackupBundle={integrations.applyBackupBundle} onExportBackup={integrations.handleExportBackup}
          onImportBackup={integrations.handleImportBackup} onRequestConfirm={integrations.setConfirmRequest}
          onNotifyResult={integrations.notifyTaskStatus} onDismissError={() => setErrorMessage(null)}
          onToggleTool={(id) => setCustomTools((prev) => prev.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)))}
          onDeleteTool={(id) => setCustomTools((prev) => prev.filter((t) => t.id !== id))}
          onSaveNewTool={(tool) => setCustomTools((prev) => [...prev, tool])}
          onVirtualFilesUpdated={setVirtualFiles} onAttachFiles={handleAttachFiles}
          onRemoveDocument={(docId) => mutateActiveSession((s) => ({ ...s, documents: s.documents.filter((d) => d.id !== docId) }))}
          onClearVault={() => { clearFileVault(); }} onChangeEngineMode={setEngineMode} onSelectPreset={selectPreset}
          onLoadModel={() => loadModel()} onUnloadModel={unloadModel}
          onChangeVerifierMode={(mode) => { setVerifierMode(mode); manageLocalAccountPrefs({ mode: 'writeVerifierMode', provider: mode }); }}
          onChangeMaxRetries={(retries) => { const c = Math.min(10, Math.max(1, retries)); setMaxVerificationRetries(c); manageLocalAccountPrefs({ mode: 'writeMaxRetries', retries: c }); }}
          onClearEpisodicMemory={() => { setEpisodicExamples([]); supabase.clearMemoriesInCloud(); }}
          onChangeTheme={setThemePreference} onRefreshBackendStatus={async () => { await Promise.all([refreshBackendStatus(), supabase.refreshStatus()]); }}
          onPromptChange={setPrompt} onToggleWebSearch={() => setWebSearchEnabled((v) => !v)} onSendPrompt={handleSendPrompt}
          onStopStreaming={() => { abortRef.current?.abort(); if (engineMode !== 'router') abortGeneration(); }}
          onApproveToolProposal={(msgId, prop, code) =>
            approveToolProposal({
              messageId: msgId, proposal: prop, editedCode: code, getAccessToken: integrations.googleAuth.getAccessToken,
              invalidateToken: integrations.googleAuth.invalidateToken, buildBackupBundle: integrations.buildBackupBundle,
              onSaveTool: (tool) => setCustomTools((prev) => [...prev.filter((t) => t.name !== tool.name), tool]),
              onVirtualFilesUpdated: setVirtualFiles, updateSession: mutateActiveSession,
            }).catch((err) => setErrorMessage(err instanceof Error ? err.message : 'Tool execution failed.'))
          }
          onRejectToolProposal={(msgId, propId) => mutateActiveSession((s) => rejectToolProposal(s, msgId, propId))}
        />
      </div>
      <RenderMobileBottomBar activeTab={activeTab} toolCount={5 + customTools.length} documentCount={activeSession.documents.length} onSelectTab={setActiveTab} />
      <RenderConfirmModal request={integrations.confirmRequest} onClose={() => integrations.setConfirmRequest(null)} />
    </div>
  );
}

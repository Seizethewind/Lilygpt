import { useRef, useState } from 'react';
import type { AgentSession, ComputeEngineMode, ExecutionRuntimeState, VerifierProviderMode, WorkspaceTab } from '../agentTypes/agentTypes.ts';
import { approveToolProposal } from '../approveToolProposal/approveToolProposal.ts';
import { attachFilesToSession } from '../attachFilesToSession/attachFilesToSession.ts';
import { buildChatTurnAlertSummary } from '../buildTaskAlertSummary/buildTaskAlertSummary.ts';
import { createEmptySession } from '../createEmptySession/createEmptySession.ts';
import { detectExecutionRuntime } from '../detectExecutionRuntime/detectExecutionRuntime.ts';
import { dispatchWorkspacePrompt } from '../dispatchWorkspacePrompt/dispatchWorkspacePrompt.ts';
import { sliceSessionForEdit, sliceSessionForRegenerate } from '../editOrRegenerateSession/editOrRegenerateSession.ts';
import { manageLocalAccountPrefs } from '../localAccountPrefs/localAccountPrefs.ts';
import { rejectToolProposal } from '../rejectToolProposal/rejectToolProposal.ts';
import { removeSessionFromList } from '../removeSessionFromList/removeSessionFromList.ts';
import { RenderAuthGate } from '../renderAuthGate/renderAuthGate.tsx';
import { RenderConfirmModal } from '../renderConfirmModal/renderConfirmModal.tsx';
import { RenderMobileBottomBar } from '../renderMobileBottomBar/renderMobileBottomBar.tsx';
import { RenderOfflineBanner } from '../renderPWAInstallPrompt/renderPWAInstallPrompt.tsx';
import { RenderSessionSidebar } from '../renderSessionSidebar/renderSessionSidebar.tsx';
import { RenderTopBar } from '../renderTopBar/renderTopBar.tsx';
import { RenderWorkspaceMain } from '../renderWorkspaceMain/renderWorkspaceMain.tsx';
import { appendEpisodicExample } from '../saveEpisodicMemory/saveEpisodicMemory.ts';
import { useLocalModelState } from '../useLocalModelState/useLocalModelState.ts';
import { useOnlineStatus } from '../useOnlineStatus/useOnlineStatus.ts';
import { usePWAInstall } from '../usePWAInstall/usePWAInstall.ts';
import { useScheduledRoutines } from '../useScheduledRoutines/useScheduledRoutines.ts';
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
  const [jsonOutputMode, setJsonOutputMode] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [verifierMode, setVerifierMode] = useState<VerifierProviderMode>(() => manageLocalAccountPrefs({ mode: 'read' }).verifierMode);
  const [maxVerificationRetries, setMaxVerificationRetries] = useState<number>(() => manageLocalAccountPrefs({ mode: 'read' }).maxVerificationRetries);
  const [runtimeState] = useState<ExecutionRuntimeState>(detectExecutionRuntime);

  const integrations = useWorkspaceIntegrations({
    sessions, customTools, episodicExamples, virtualFiles,
    setSessions, setCustomTools, setEpisodicExamples, setVirtualFiles, setActiveSessionId, onError: setErrorMessage,
  });

  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();
  const acct = integrations.googleAuth.account;
  const isAuthorized = acct.isSignedIn && acct.hasToken && acct.ageVerified13Plus && !acct.underAgeBlocked;
  const supabase = useSupabaseSync({ isAuthorized, userEmail: acct.userEmail, sessions, episodicExamples, setSessions });
  const routinesState = useScheduledRoutines({
    isAuthorized, isOnline, hasToken: acct.hasToken, weatherLocation: integrations.weatherLocation,
    getAccessToken: integrations.googleAuth.getAccessToken,
    invalidateToken: integrations.googleAuth.invalidateToken,
    onNotifyDigest: (t, d, b, channels) =>
      integrations.notifyTaskStatus('Notice', t, d, b, { category: 'routine', channelOverride: channels }),
    onRunCustomPrompt: async (p) => { setActiveTab('workspace'); await handleSendPrompt(p); },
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
  const mutateActiveSession = (updater: (session: AgentSession) => AgentSession) => setSessions((prev) => prev.map((s) => (s.id === activeSession.id ? updater(s) : s)));
  const createFreshSession = () => { const f = createEmptySession(); setSessions((prev) => [f, ...prev]); setActiveSessionId(f.id); setActiveTab('workspace'); };
  const handleAttachFiles = async (files: FileList) => {
    setErrorMessage(null);
    const { attached, errors } = await attachFilesToSession(files);
    if (attached.length > 0) mutateActiveSession((s) => ({ ...s, updatedAt: new Date().toISOString(), documents: [...s.documents, ...attached] }));
    if (errors.length > 0) setErrorMessage(errors.join(' '));
  };
  const handleSendPrompt = async (overridePrompt?: string, sessionOverride?: AgentSession) => {
    const targetSession = sessionOverride ?? activeSession;
    const hasAttachedImage = targetSession.documents.some((d) => d.mimeType.startsWith('image/'));
    const fallbackImgPrompt = hasAttachedImage
      ? (jsonOutputMode ? 'Extract structured JSON from the attached image.' : 'Recognize everything in the attached image and transcribe any visible text.')
      : '';
    const text = (overridePrompt ?? prompt).trim() || fallbackImgPrompt;
    if (!text || isStreaming) return;
    setErrorMessage(null);
    if (!overridePrompt) setPrompt('');
    setIsStreaming(true);
    try {
      const turnRes = await dispatchWorkspacePrompt({
        engineMode, session: targetSession, text, webSearchEnabled, jsonOutputMode, customTools, episodicExamples,
        verifierMode, maxVerificationRetries, modelState, weatherLocation: integrations.weatherLocation,
        loadModel, localGenerateText: generateText, abortRef,
        getAccessToken: integrations.googleAuth.getAccessToken,
        invalidateToken: integrations.googleAuth.invalidateToken, updateSession: mutateActiveSession,
        onAssistantMessageCreated: () => {},
        onSaveEpisodic: (example) => setEpisodicExamples((prev) => appendEpisodicExample(prev, example)),
        onHistoryRecorded: () => { supabase.refreshStatus(); },
      });
      const alert = buildChatTurnAlertSummary({ promptText: text, assistantMessage: turnRes.assistantMessage });
      integrations.notifyTaskStatus('Complete', alert.title, alert.detail, alert.bullets, { category: 'chat' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent turn failed.';
      setErrorMessage(msg);
      integrations.notifyTaskStatus(
        'Failed',
        text.slice(0, 64),
        `Lilygpt could not finish your request: ${msg}`,
        [`Request: ${text.slice(0, 140)}`, `Error: ${msg}`],
        { category: 'task' }
      );
    } finally {
      setIsStreaming(false);
      if (engineMode === 'router' && isOnline) refreshRouterStatus();
    }
  };

  return (
    <div className="flex h-dvh flex-col bg-[#F8FAFC] dark:bg-[#09090F] text-slate-900 dark:text-slate-100 figma-canvas-glow">
      <RenderTopBar
        activeTab={activeTab} toolCount={6 + customTools.length} documentCount={activeSession.documents.length}
        canInstallPwa={pwa.canInstall} showIosInstallGuide={pwa.showIosGuide}
        onPromptInstallPwa={() => { void pwa.promptInstall(); }} onCloseIosInstallGuide={() => pwa.setShowIosGuide(false)}
        onSelectTab={setActiveTab} onToggleSidebar={() => setIsSidebarOpen((v) => !v)} onCreateSession={createFreshSession}
      />
      <RenderOfflineBanner isOnline={isOnline} />
      <div className="flex flex-1 overflow-hidden">
        <RenderSessionSidebar
          sessions={sessions} activeSessionId={activeSession.id} isOpenMobile={isSidebarOpen}
          onCloseMobile={() => setIsSidebarOpen(false)}
          onSelectSession={(id) => { setActiveSessionId(id); setActiveTab('workspace'); }}
          onRenameSession={(id, title) => { setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s))); supabase.renameSessionInCloud(id, title); }}
          onDeleteSession={(id) => { const r = removeSessionFromList(sessions, id, activeSession.id); setSessions(r.nextSessions); setActiveSessionId(r.nextActiveId); supabase.deleteSessionInCloud(id); }}
        />
        <RenderWorkspaceMain
          activeTab={activeTab} activeSession={activeSession} errorMessage={errorMessage}
          customTools={customTools} virtualFiles={virtualFiles} runtimeState={runtimeState}
          prompt={prompt} webSearchEnabled={webSearchEnabled} jsonOutputMode={jsonOutputMode} isStreaming={isStreaming}
          engineMode={engineMode} routerStatus={routerStatus} vaultStats={vaultStats}
          presets={presets} modelState={modelState} verifierMode={verifierMode}
          verifierStatus={verifierStatus} maxVerificationRetries={maxVerificationRetries}
          episodicMemoryCount={episodicExamples.length} themePreference={themePreference}
          googleAccount={acct} supabaseSyncStatus={supabase.syncStatus} routinesState={routinesState}
          telegramPrefs={integrations.telegramPrefs} weatherLocation={integrations.weatherLocation}
          onUpdateTelegramPrefs={integrations.updateTelegramPrefs} onUpdateWeatherLocation={integrations.updateWeatherLocation}
          onSyncSupabase={supabase.syncNow} onResumeHistoryChat={(id) => { setActiveSessionId(id); setActiveTab('workspace'); }}
          onFollowUpHistoryPrompt={(text) => { setPrompt(text); setActiveTab('workspace'); }} onStartNewChat={createFreshSession}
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
          onPromptChange={setPrompt} onToggleWebSearch={() => setWebSearchEnabled((v) => !v)} onToggleJsonOutput={() => setJsonOutputMode((v) => !v)}
          onSendPrompt={(override) => { void handleSendPrompt(override); }}
          onStopStreaming={() => { abortRef.current?.abort(); if (engineMode !== 'router' || !isOnline) abortGeneration(); }}
          onEditPrompt={(msgId) => { const r = sliceSessionForEdit(activeSession, msgId); if (r.restoredText !== null) { mutateActiveSession(() => r.nextSession); setPrompt(r.restoredText); } }}
          onRegenerateReply={(msgId) => { const r = sliceSessionForRegenerate(activeSession, msgId); if (r.promptToRun) { mutateActiveSession(() => r.nextSession); void handleSendPrompt(r.promptToRun, r.nextSession); } }}
          onApproveToolProposal={(msgId, prop, code) => {
            void approveToolProposal({
              messageId: msgId, proposal: prop, editedCode: code, getAccessToken: integrations.googleAuth.getAccessToken,
              invalidateToken: integrations.googleAuth.invalidateToken, buildBackupBundle: integrations.buildBackupBundle,
              onSaveTool: (tool) => setCustomTools((prev) => [...prev.filter((t) => t.name !== tool.name), tool]),
              onVirtualFilesUpdated: setVirtualFiles, updateSession: mutateActiveSession, onNotifyResult: integrations.notifyTaskStatus,
            }).catch((err) => setErrorMessage(err instanceof Error ? err.message : 'Tool execution failed.'));
          }}
          onRejectToolProposal={(msgId, propId) => mutateActiveSession((s) => rejectToolProposal(s, msgId, propId))}
        />
      </div>
      <RenderMobileBottomBar activeTab={activeTab} toolCount={6 + customTools.length} documentCount={activeSession.documents.length} onSelectTab={setActiveTab} />
      <RenderConfirmModal request={integrations.confirmRequest} onClose={() => integrations.setConfirmRequest(null)} />
    </div>
  );
}

import { useState } from 'react';
import type {
  AgentSession,
  CustomTool,
  EpisodicExample,
  VirtualFileEntry,
  WorkspaceBackupBundle,
  WorkspaceConfirmRequest,
} from '../agentTypes/agentTypes.ts';
import { exportWorkspaceBundle } from '../exportWorkspaceBundle/exportWorkspaceBundle.ts';
import { runGoogleDriveAction } from '../googleDriveService/googleDriveService.ts';
import { parseWorkspaceBackupFile } from '../parseWorkspaceBackupFile/parseWorkspaceBackupFile.ts';
import { sendTaskAlertEmail } from '../sendTaskAlertEmail/sendTaskAlertEmail.ts';
import { useGoogleWorkspaceAuth } from '../useGoogleWorkspaceAuth/useGoogleWorkspaceAuth.ts';

export function useWorkspaceIntegrations(params: {
  sessions: AgentSession[];
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  virtualFiles: VirtualFileEntry[];
  setSessions: (sessions: AgentSession[]) => void;
  setCustomTools: (tools: CustomTool[]) => void;
  setEpisodicExamples: (examples: EpisodicExample[]) => void;
  setVirtualFiles: (files: VirtualFileEntry[]) => void;
  setActiveSessionId: (id: string) => void;
  onError: (message: string) => void;
}) {
  const googleAuth = useGoogleWorkspaceAuth();
  const [confirmRequest, setConfirmRequest] = useState<WorkspaceConfirmRequest | null>(null);
  const [isSyncingProfile, setIsSyncingProfile] = useState(false);

  const buildBackupBundle = (): WorkspaceBackupBundle => ({
    version: 1,
    exportedAt: new Date().toISOString(),
    sessions: params.sessions,
    customTools: params.customTools,
    episodicExamples: params.episodicExamples,
    virtualFiles: params.virtualFiles,
  });

  const applyBackupBundle = (bundle: WorkspaceBackupBundle): void => {
    if (bundle.sessions.length > 0) {
      params.setSessions(bundle.sessions);
      params.setActiveSessionId(bundle.sessions[0].id);
    }
    params.setCustomTools(bundle.customTools);
    params.setEpisodicExamples(bundle.episodicExamples);
    params.setVirtualFiles(bundle.virtualFiles);
  };

  const syncProgressAfterAuth = async (authRes: { token: string; mode: 'signup' | 'signin' }): Promise<void> => {
    setIsSyncingProfile(true);
    try {
      if (authRes.mode === 'signup') {
        await runGoogleDriveAction({ mode: 'upload', token: authRes.token, bundle: buildBackupBundle() });
      } else {
        const isBlank =
          params.sessions.length <= 1 &&
          params.sessions[0]?.messages.length === 0 &&
          params.sessions[0]?.documents.length === 0;
        if (isBlank) {
          const listRes = await runGoogleDriveAction({ mode: 'list', token: authRes.token });
          const latest = listRes.files?.[0];
          if (latest) {
            const dlRes = await runGoogleDriveAction({
              mode: 'download',
              token: authRes.token,
              fileId: latest.id,
            });
            if (dlRes.bundle) applyBackupBundle(dlRes.bundle);
          }
        }
      }
    } catch {
      // Non-fatal: user remains authenticated locally with OPFS storage
    } finally {
      setIsSyncingProfile(false);
    }
  };

  const handleAuthGateSubmit = async (authParams: {
    mode: 'signup' | 'signin';
    username?: string;
    gmail?: string;
    gender?: string;
  }): Promise<void> => {
    const authRes = await googleAuth.authenticateWithGoogle({
      ...authParams,
      checkDriveAlreadyRegistered: async (token) => {
        try {
          const listRes = await runGoogleDriveAction({ mode: 'list', token });
          return (listRes.files?.length ?? 0) > 0;
        } catch {
          return false;
        }
      },
    });
    if (authRes) await syncProgressAfterAuth(authRes);
  };

  const handleFallbackDobSubmit = async (dob: string): Promise<void> => {
    const authRes = await googleAuth.submitFallbackDob(dob);
    if (authRes) await syncProgressAfterAuth(authRes);
  };

  const handleExportBackup = (): void => {
    exportWorkspaceBundle(buildBackupBundle());
  };

  const handleImportBackup = async (file: File): Promise<void> => {
    try {
      const bundle = await parseWorkspaceBackupFile(file);
      applyBackupBundle(bundle);
    } catch (err) {
      params.onError(err instanceof Error ? err.message : 'Could not import backup file.');
    }
  };

  const notifyTaskStatus = (kind: 'Complete' | 'Failed' | 'Notice', title: string, detail: string): void => {
    sendTaskAlertEmail({
      account: googleAuth.account,
      getAccessToken: googleAuth.getAccessToken,
      invalidateToken: googleAuth.invalidateToken,
      kind,
      title,
      detail,
    });
  };

  return {
    googleAuth,
    confirmRequest,
    setConfirmRequest,
    isSyncingProfile,
    handleAuthGateSubmit,
    handleFallbackDobSubmit,
    buildBackupBundle,
    applyBackupBundle,
    handleExportBackup,
    handleImportBackup,
    notifyTaskStatus,
  };
}

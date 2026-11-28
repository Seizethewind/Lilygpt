import { useEffect, useState } from 'react';
import type {
  DriveBackupFile,
  GoogleAccountState,
  WorkspaceBackupBundle,
  WorkspaceConfirmRequest,
} from '../agentTypes/agentTypes.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';
import { runGoogleDriveAction } from '../googleDriveService/googleDriveService.ts';
import { RenderGoogleSignInButton } from '../renderGoogleSignInButton/renderGoogleSignInButton.tsx';

export function RenderDriveBackupPanel(props: {
  account: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onGoogleSignIn: () => Promise<string | null>;
  buildBackupBundle: () => WorkspaceBackupBundle;
  onApplyBackupBundle: (bundle: WorkspaceBackupBundle) => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotifyResult: (kind: 'Complete' | 'Failed', title: string, detail: string) => void;
}) {
  const [files, setFiles] = useState<DriveBackupFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const loadFiles = async (explicitToken?: string | null) => {
    const token = explicitToken ?? props.getAccessToken();
    if (!token) return;
    setBusy(true);
    setStatusNote(null);
    try {
      const res = await runGoogleDriveAction({ mode: 'list', token });
      setFiles(res.files ?? []);
    } catch (err) {
      if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
        props.invalidateToken();
        setStatusNote('Session expired. Reconnect Google.');
      } else {
        setStatusNote(err instanceof Error ? err.message : 'Drive sync failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (props.account.hasToken) loadFiles();
  }, [props.account.hasToken]);

  const handleBackupNew = async () => {
    const token = props.getAccessToken();
    if (!token) return;
    setBusy(true);
    setStatusNote(null);
    try {
      const res = await runGoogleDriveAction({ mode: 'upload', token, bundle: props.buildBackupBundle() });
      await loadFiles(token);
      setStatusNote(`Saved ${res.uploaded?.name ?? 'backup'}`);
      props.onNotifyResult('Complete', 'Drive Backup', `Saved ${res.uploaded?.name ?? 'snapshot'} to Lilygpt folder.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup failed.';
      if (msg === 'GOOGLE_TOKEN_EXPIRED') props.invalidateToken();
      setStatusNote(msg);
      props.onNotifyResult('Failed', 'Drive Backup', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (file: DriveBackupFile) => {
    const token = props.getAccessToken();
    if (!token) return;
    setBusy(true);
    setStatusNote(null);
    try {
      const res = await runGoogleDriveAction({ mode: 'download', token, fileId: file.id });
      if (res.bundle) {
        props.onApplyBackupBundle(res.bundle);
        setStatusNote(`Restored ${file.name}`);
        props.onNotifyResult('Complete', 'Drive Restore', `Restored workspace from ${file.name}.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore failed.';
      if (msg === 'GOOGLE_TOKEN_EXPIRED') props.invalidateToken();
      setStatusNote(msg);
      props.onNotifyResult('Failed', 'Drive Restore', msg);
    } finally {
      setBusy(false);
    }
  };

  const askOverwrite = (file: DriveBackupFile) =>
    props.onRequestConfirm({
      title: 'Overwrite Drive backup?',
      summary: `Replace "${file.name}" in your Lilygpt folder?`,
      details: [file.name, `Modified: ${formatTimestamp(file.modifiedTime)}`],
      confirmLabel: 'Overwrite',
      onConfirm: async () => {
        const token = props.getAccessToken();
        if (!token) return;
        await runGoogleDriveAction({ mode: 'upload', token, bundle: props.buildBackupBundle(), overwriteFileId: file.id });
        await loadFiles(token);
        setStatusNote(`Updated ${file.name}`);
        props.onNotifyResult('Complete', 'Drive Backup', `Updated ${file.name}.`);
      },
    });

  const askDelete = (file: DriveBackupFile) =>
    props.onRequestConfirm({
      title: 'Delete Drive backup?',
      summary: `Remove "${file.name}" from your Lilygpt folder?`,
      details: [file.name, formatByteSize(file.sizeBytes)],
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        const token = props.getAccessToken();
        if (!token) return;
        await runGoogleDriveAction({ mode: 'delete', token, fileId: file.id });
        setFiles((prev) => prev.filter((item) => item.id !== file.id));
        setStatusNote(`Deleted ${file.name}`);
      },
    });

  if (!props.account.hasToken) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Google Drive</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Sync Lilygpt folder backups</p>
        </div>
        <RenderGoogleSignInButton
          disabled={props.account.isSigningIn}
          label={props.account.isSignedIn ? 'Reconnect Google' : 'Sign in with Google'}
          onClick={() => props.onGoogleSignIn().then((tok) => { if (tok) loadFiles(tok); })}
        />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-[#252A41] pb-3">
        <span className="text-sm font-semibold text-slate-900 dark:text-white">Google Drive</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={busy} onClick={() => loadFiles()} className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0">
            Refresh
          </button>
          <button type="button" disabled={busy} onClick={handleBackupNew} className="min-h-[38px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0">
            {busy ? 'Syncing' : 'Backup'}
          </button>
        </div>
      </div>
      {statusNote && <p className="text-xs text-slate-600 dark:text-slate-300">{statusNote}</p>}
      {files.length === 0 ? (
        <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">No Drive backups</p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-[#252A41]">
          {files.map((file) => (
            <div key={file.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">{file.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatByteSize(file.sizeBytes)} · {formatTimestamp(file.modifiedTime)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button type="button" disabled={busy} onClick={() => handleRestore(file)} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-2.5 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">Restore</button>
                <button type="button" disabled={busy} onClick={() => askOverwrite(file)} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-2.5 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">Update</button>
                <button type="button" disabled={busy} onClick={() => askDelete(file)} className="min-h-[36px] px-2 text-xs text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

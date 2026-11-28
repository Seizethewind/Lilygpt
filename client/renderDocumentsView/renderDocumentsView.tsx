import { useRef, useState } from 'react';
import type {
  AttachedDocument,
  GoogleAccountState,
  StorageVaultStats,
  WorkspaceBackupBundle,
  WorkspaceConfirmRequest,
} from '../agentTypes/agentTypes.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';
import { RenderDocumentPreviewCard } from '../renderDocumentPreviewCard/renderDocumentPreviewCard.tsx';
import { RenderDriveBackupPanel } from '../renderDriveBackupPanel/renderDriveBackupPanel.tsx';

export function RenderDocumentsView(props: {
  documents: AttachedDocument[];
  vaultStats: StorageVaultStats;
  googleAccount: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onGoogleSignIn: () => Promise<string | null>;
  buildBackupBundle: () => WorkspaceBackupBundle;
  onApplyBackupBundle: (bundle: WorkspaceBackupBundle) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotifyResult: (kind: 'Complete' | 'Failed', title: string, detail: string) => void;
  onAttachFiles: (files: FileList) => void;
  onRemoveDocument: (id: string) => void;
  onClearVault: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showDrive, setShowDrive] = useState(false);
  const selectedDoc = props.documents.find((doc) => doc.id === selectedId) ?? props.documents[0] ?? null;
  const hasData = props.documents.length > 0 || props.vaultStats.documentCount > 0;

  return (
    <section className="mx-auto w-full max-w-4xl p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 dark:border-[#252A41] pb-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6" />
          </svg>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Files</h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.yaml,.yml,.pdf,image/*"
            onChange={(e) => { if (e.target.files?.length) { props.onAttachFiles(e.target.files); e.target.value = ''; } }}
            className="hidden"
          />
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) { props.onImportBackup(f); e.target.value = ''; } }}
            className="hidden"
          />
          <button type="button" onClick={props.onExportBackup} className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
            <span>Export</span>
          </button>
          <button type="button" onClick={() => importRef.current?.click()} className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDrive((v) => !v)}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              showDrive ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] text-slate-700 dark:text-slate-200'
            }`}
          >
            <span>Drive</span>
          </button>
          {hasData && (
            <button type="button" onClick={props.onClearVault} className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
              <span>Clear</span>
            </button>
          )}
          <button type="button" onClick={() => inputRef.current?.click()} className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-500 hover:to-violet-500 whitespace-nowrap shrink-0">
            <span>Upload</span>
          </button>
        </div>
      </div>

      {showDrive && (
        <RenderDriveBackupPanel
          account={props.googleAccount}
          getAccessToken={props.getAccessToken}
          invalidateToken={props.invalidateToken}
          onGoogleSignIn={props.onGoogleSignIn}
          buildBackupBundle={props.buildBackupBundle}
          onApplyBackupBundle={props.onApplyBackupBundle}
          onRequestConfirm={props.onRequestConfirm}
          onNotifyResult={props.onNotifyResult}
        />
      )}

      {props.documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 px-4 py-14 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] text-indigo-600 dark:text-indigo-400">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6" />
            </svg>
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">No files</p>
          <button type="button" onClick={() => inputRef.current?.click()} className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-500 hover:to-violet-500 whitespace-nowrap shrink-0">
            <span>Upload</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-[260px_1fr] items-stretch">
          <div className="divide-y divide-slate-100 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 overflow-hidden">
            {props.documents.map((doc) => (
              <div key={doc.id} className={`flex items-center justify-between gap-2 p-3 transition-colors ${selectedDoc?.id === doc.id ? 'bg-indigo-50/50 dark:bg-indigo-950/30' : 'hover:bg-slate-50/70 dark:hover:bg-[#181B2C]/60'}`}>
                <button type="button" onClick={() => setSelectedId(doc.id)} className="min-w-0 flex-1 min-h-[40px] text-left">
                  <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{doc.name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{formatByteSize(doc.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTimestamp(doc.addedAt)}</span>
                  </div>
                </button>
                <button type="button" onClick={() => props.onRemoveDocument(doc.id)} aria-label={`Remove ${doc.name}`} className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
          {selectedDoc && <RenderDocumentPreviewCard document={selectedDoc} />}
        </div>
      )}
    </section>
  );
}

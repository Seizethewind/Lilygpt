import { useRef, useState } from 'react';
import type { AttachedDocument, StorageVaultStats } from '../agentTypes/agentTypes.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';

export function RenderDocumentsView(props: {
  documents: AttachedDocument[];
  vaultStats: StorageVaultStats;
  onAttachFiles: (files: FileList) => void;
  onRemoveDocument: (id: string) => void;
  onClearVault: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedDoc =
    props.documents.find((doc) => doc.id === selectedId) ?? props.documents[0] ?? null;

  return (
    <section className="mx-auto w-full max-w-5xl p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-[#252A41] pb-4">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-slate-900 dark:text-white">
            Session Documents & File Vault
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            IndexedDB Vault: {props.vaultStats.documentCount} docs · {props.vaultStats.workspaceFileCount} workspace files ·{' '}
            {formatByteSize(props.vaultStats.usedBytes)}
            {props.vaultStats.quotaBytes > 0 ? ` / ${formatByteSize(props.vaultStats.quotaBytes)}` : ''} ·{' '}
            {props.vaultStats.persisted ? 'Persistent' : 'Standard'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.yaml,.yml,.pdf,image/*"
            onChange={(e) => {
              if (e.target.files?.length) {
                props.onAttachFiles(e.target.files);
                e.target.value = '';
              }
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={props.onClearVault}
            disabled={props.vaultStats.documentCount === 0 && props.vaultStats.workspaceFileCount === 0}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#181B2C] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Clear Vault
          </button>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="min-h-[40px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-500 hover:to-violet-500 whitespace-nowrap shrink-0"
          >
            Upload Documents
          </button>
        </div>
      </div>

      {props.documents.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 p-8 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            No documents attached to this session yet. Upload a file to store it in your persistent vault.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-[280px_1fr] items-stretch">
          <div className="space-y-2">
            {props.documents.map((doc) => (
              <div
                key={doc.id}
                className={`rounded-xl border p-3 transition-colors ${
                  selectedDoc?.id === doc.id
                    ? 'border-indigo-400 dark:border-indigo-500/60 bg-indigo-50/40 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(doc.id)}
                  className="w-full min-h-[40px] text-left"
                >
                  <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {doc.name}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{formatByteSize(doc.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTimestamp(doc.addedAt)}</span>
                  </div>
                </button>
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => props.onRemoveDocument(doc.id)}
                    className="text-xs text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>

          {selectedDoc && (
            <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-5">
              <div className="mb-3 flex items-center justify-between gap-4 border-b border-slate-100 dark:border-[#252A41] pb-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{selectedDoc.name}</h2>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{selectedDoc.mimeType}</span>
              </div>
              {selectedDoc.textContent ? (
                <pre className="max-h-[460px] overflow-auto whitespace-pre-wrap font-mono text-xs leading-6 text-slate-700 dark:text-slate-200">
                  {selectedDoc.textContent}
                </pre>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Binary multimodal payload ready ({formatByteSize(selectedDoc.sizeBytes)}).
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

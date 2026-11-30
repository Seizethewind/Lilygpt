import { useState } from 'react';
import type { WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';

export function RenderConfirmModal(props: {
  request: WorkspaceConfirmRequest | null;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!props.request) return null;

  const handleClose = () => {
    setErrorMsg(null);
    props.onClose();
  };

  const handleConfirm = async () => {
    if (busy || !props.request) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await props.request.onConfirm();
      setErrorMsg(null);
      props.onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={props.request.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] p-5 shadow-xl space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
              props.request.danger
                ? 'border-red-200 bg-red-50 text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400'
                : 'border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-indigo-400'
            }`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
              <path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {props.request.title}
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {props.request.summary}
            </p>
          </div>
        </div>

        {props.request.details.length > 0 && (
          <div className="max-h-40 overflow-auto rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0B0D16] p-3 space-y-1.5">
            {props.request.details.map((line, idx) => (
              <div key={idx} className="truncate font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {line}
              </div>
            ))}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="min-h-[42px] rounded-xl border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#181B2C] px-4 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className={`min-h-[42px] rounded-xl px-4 text-xs font-medium text-white whitespace-nowrap shrink-0 disabled:opacity-50 ${
              props.request.danger
                ? 'bg-red-600 hover:bg-red-500'
                : 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500'
            }`}
          >
            {busy ? 'Working' : props.request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

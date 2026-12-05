import { useState } from 'react';
import type { PendingToolProposal } from '../agentTypes/agentTypes.ts';

export function RenderToolProposalCard(props: {
  proposal: PendingToolProposal;
  onApprove: (proposal: PendingToolProposal, editedCode: string) => void | Promise<void>;
  onReject: (proposalId: string) => void;
}) {
  const [editedCode, setEditedCode] = useState(props.proposal.code);
  const [isApproving, setIsApproving] = useState(false);

  const isWorkspaceAction =
    props.proposal.targetRuntime === 'gmail-action' ||
    props.proposal.targetRuntime === 'drive-action' ||
    props.proposal.targetRuntime === 'calendar-action' ||
    props.proposal.targetRuntime === 'tasks-action' ||
    props.proposal.targetRuntime === 'telegram-action' ||
    props.proposal.targetRuntime === 'mcp-action';

  const statusText =
    props.proposal.status === 'approved'
      ? 'Approved & Executed'
      : props.proposal.status === 'rejected'
        ? 'Rejected'
        : 'Pending Approval';

  const statusClass =
    props.proposal.status === 'approved'
      ? 'text-emerald-700 dark:text-emerald-400'
      : props.proposal.status === 'rejected'
        ? 'text-red-700 dark:text-red-400'
        : 'text-amber-700 dark:text-amber-400';

  const runtimeLabel =
    props.proposal.targetRuntime === 'gmail-action'
      ? 'Gmail Action'
      : props.proposal.targetRuntime === 'drive-action'
        ? 'Google Drive Action'
        : props.proposal.targetRuntime === 'calendar-action'
          ? 'Google Calendar Action'
          : props.proposal.targetRuntime === 'tasks-action'
            ? 'Google Tasks Action'
            : props.proposal.targetRuntime === 'telegram-action'
              ? 'Telegram Message'
              : props.proposal.targetRuntime === 'mcp-action'
                ? 'External MCP Tool'
                : props.proposal.targetRuntime === 'node-webcontainer'
                  ? 'Node.js WebContainer'
                  : 'Worker Sandbox';

  const handleApproveClick = async () => {
    if (isApproving) return;
    setIsApproving(true);
    try {
      await props.onApprove(props.proposal, editedCode);
    } finally {
      setIsApproving(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {props.proposal.name}
          </span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-500 dark:text-slate-400">{runtimeLabel}</span>
          {props.proposal.virtualPath && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-500 dark:text-slate-400">{props.proposal.virtualPath}</span>
            </>
          )}
        </div>
        <span className={`font-medium ${statusClass}`}>{statusText}</span>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-300">{props.proposal.description}</p>

      {isWorkspaceAction ? (
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] p-2.5 font-mono text-xs text-slate-800 dark:text-slate-100">
          {props.proposal.code}
        </pre>
      ) : (
        <textarea
          rows={5}
          value={editedCode}
          readOnly={props.proposal.status !== 'pending'}
          onChange={(e) => setEditedCode(e.target.value)}
          className="w-full rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] p-2.5 font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
        />
      )}

      {props.proposal.status === 'pending' && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isApproving}
            onClick={handleApproveClick}
            className="min-h-[40px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-1.5 text-xs font-medium text-white hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isApproving ? 'Running...' : 'Approve & Run'}
          </button>
          <button
            type="button"
            disabled={isApproving}
            onClick={() => props.onReject(props.proposal.id)}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Reject
          </button>
        </div>
      )}

      {props.proposal.executionOutput && (
        <pre className="overflow-auto rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] p-2.5 font-mono text-xs text-slate-800 dark:text-slate-200">
          {props.proposal.executionOutput}
        </pre>
      )}
    </div>
  );
}

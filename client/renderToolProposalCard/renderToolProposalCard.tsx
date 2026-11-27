import { useState } from 'react';
import type { PendingToolProposal } from '../agentTypes/agentTypes.ts';

export function RenderToolProposalCard(props: {
  proposal: PendingToolProposal;
  onApprove: (proposal: PendingToolProposal, editedCode: string) => void;
  onReject: (proposalId: string) => void;
}) {
  const [editedCode, setEditedCode] = useState(props.proposal.code);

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
    props.proposal.targetRuntime === 'node-webcontainer'
      ? 'Node.js WebContainer'
      : 'Worker Sandbox';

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

      <textarea
        rows={5}
        value={editedCode}
        readOnly={props.proposal.status !== 'pending'}
        onChange={(e) => setEditedCode(e.target.value)}
        className="w-full rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] p-2.5 font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
      />

      {props.proposal.status === 'pending' && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => props.onApprove(props.proposal, editedCode)}
            className="min-h-[40px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-1.5 text-xs font-medium text-white hover:from-indigo-500 hover:to-violet-500 whitespace-nowrap shrink-0"
          >
            Approve & Run
          </button>
          <button
            type="button"
            onClick={() => props.onReject(props.proposal.id)}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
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

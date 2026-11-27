import { useState } from 'react';
import type { ChatMessage, PendingToolProposal } from '../agentTypes/agentTypes.ts';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';
import { RenderMessageProse } from '../renderMessageProse/renderMessageProse.tsx';
import { RenderToolProposalCard } from '../renderToolProposalCard/renderToolProposalCard.tsx';

export function RenderMessageItem(props: {
  message: ChatMessage;
  isStreaming: boolean;
  onInspectTrace: (messageId: string) => void;
  onApproveToolProposal: (
    messageId: string,
    proposal: PendingToolProposal,
    editedCode: string
  ) => void;
  onRejectToolProposal: (messageId: string, proposalId: string) => void;
}) {
  const [showLocalDraft, setShowLocalDraft] = useState(false);
  const isUser = props.message.role === 'user';
  const report = props.message.verificationReport;

  const badgeText =
    report?.verdict === 'verified'
      ? `Verified · ${report.provider}`
      : report?.verdict === 'corrected'
        ? `Corrected · ${report.provider}`
        : report?.verdict === 'error'
          ? 'Verifier Unconfigured'
          : null;

  const badgeColor =
    report?.verdict === 'verified'
      ? 'text-emerald-700 dark:text-emerald-400'
      : report?.verdict === 'corrected'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-red-700 dark:text-red-400';

  return (
    <article
      className={`rounded-2xl border px-4 sm:px-5 py-4 ${
        isUser
          ? 'ml-auto max-w-[88%] sm:max-w-[82%] border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/30'
          : 'border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {isUser ? 'You' : 'Lilygpt'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatTimestamp(props.message.createdAt)}</span>
          {!isUser && props.message.traceSteps.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => props.onInspectTrace(props.message.id)}
                className="text-indigo-600 dark:text-indigo-400 underline decoration-indigo-300 dark:decoration-indigo-700 underline-offset-2 hover:text-indigo-800 dark:hover:text-indigo-300 whitespace-nowrap shrink-0"
              >
                {props.message.traceSteps.length} trace steps
              </button>
            </>
          )}
          {badgeText && (
            <>
              <span aria-hidden="true">·</span>
              <span className={`font-medium ${badgeColor}`}>{badgeText}</span>
            </>
          )}
        </div>

        {props.isStreaming && !isUser && (
          <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">Streaming response</span>
        )}
      </div>

      {props.message.content ? (
        <RenderMessageProse content={props.message.content} />
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">Thinking and preparing response...</p>
      )}

      {report && report.issues.length > 0 && (
        <div className="mt-3 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {report.hallucinationDetected ? 'Correction Applied' : 'Verification Note'}
            </span>
            {props.message.localDraft && report.hallucinationDetected && (
              <button
                type="button"
                onClick={() => setShowLocalDraft((v) => !v)}
                className="text-indigo-600 dark:text-indigo-400 underline hover:text-indigo-800 dark:hover:text-indigo-300"
              >
                {showLocalDraft ? 'Hide draft' : 'Show draft'}
              </button>
            )}
          </div>
          <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300 space-y-0.5">
            {report.issues.map((issue, idx) => (
              <li key={idx}>{issue}</li>
            ))}
          </ul>
          {showLocalDraft && props.message.localDraft && (
            <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] p-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
              {props.message.localDraft}
            </pre>
          )}
        </div>
      )}

      {props.message.pendingToolProposals?.map((proposal) => (
        <RenderToolProposalCard
          key={proposal.id}
          proposal={proposal}
          onApprove={(prop, code) =>
            props.onApproveToolProposal(props.message.id, prop, code)
          }
          onReject={(propId) => props.onRejectToolProposal(props.message.id, propId)}
        />
      ))}

      {!isUser && props.message.sources.length > 0 && (
        <div className="mt-4 border-t border-slate-100 dark:border-[#252A41] pt-3">
          <div className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            Verified web sources ({props.message.sources.length})
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {props.message.sources.map((source, idx) => (
              <a
                key={source.url}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-slate-700 dark:text-slate-300 underline decoration-slate-300 dark:decoration-slate-700 underline-offset-2 hover:text-indigo-600 dark:hover:text-indigo-400"
              >
                {idx + 1}. {source.title}
              </a>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

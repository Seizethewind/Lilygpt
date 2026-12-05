import { memo, useState } from 'react';
import type { ChatMessage, PendingToolProposal } from '../agentTypes/agentTypes.ts';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';
import { RenderMessageActions } from '../renderMessageActions/renderMessageActions.tsx';
import { RenderMessageProse } from '../renderMessageProse/renderMessageProse.tsx';
import { RenderToolProposalCard } from '../renderToolProposalCard/renderToolProposalCard.tsx';

function formatRouteLabel(routedVia?: ChatMessage['routedVia']): string | null {
  if (routedVia === 'gemini') return 'Gemini 4 Hydrogen';
  if (routedVia === 'router') return 'Router';
  if (routedVia === 'modal') return 'Cloud GPU (legacy)';
  if (routedVia === 'local') return 'Local WebGPU';
  return null;
}

export const RenderMessageItem = memo(
  function RenderMessageItem(props: {
    message: ChatMessage;
    isStreaming: boolean;
    onApproveToolProposal: (messageId: string, proposal: PendingToolProposal, editedCode: string) => void;
    onRejectToolProposal: (messageId: string, proposalId: string) => void;
    onEditPrompt?: (messageId: string, content: string) => void;
    onRegenerateReply?: (messageId: string) => void;
  }) {
  const [showLocalDraft, setShowLocalDraft] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const isUser = props.message.role === 'user';
  const report = props.message.verificationReport;
  const routeLabel = formatRouteLabel(props.message.routedVia);

  const runningAttemptStep = props.message.traceSteps.find(
    (s) => s.status === 'running' && s.label.startsWith('Fact-Check')
  );

  const attemptsTag =
    report?.attemptsUsed && report?.maxAttempts
      ? ` (${report.attemptsUsed}/${report.maxAttempts})`
      : '';

  const badgeText =
    report?.verdict === 'verified'
      ? `Verified${attemptsTag}`
      : report?.verdict === 'corrected'
        ? `Corrected${attemptsTag}`
        : report?.verdict === 'failed'
          ? `Failed${attemptsTag}`
          : report?.verdict === 'error'
            ? 'Unverified'
            : null;

  const badgeColor =
    report?.verdict === 'verified'
      ? 'text-emerald-700 dark:text-emerald-400'
      : report?.verdict === 'corrected'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-red-700 dark:text-red-400';

  return (
    <article
      className={`rounded-2xl border px-4 sm:px-5 py-3.5 ${
        isUser
          ? 'ml-auto max-w-[88%] sm:max-w-[80%] border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/30'
          : 'border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900 dark:text-slate-100">{isUser ? 'You' : 'Lilygpt'}</span>
          {!isUser && routeLabel && <><span aria-hidden="true">·</span><span>{routeLabel}</span></>}
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatTimestamp(props.message.createdAt)}</span>
          {!isUser && props.message.traceSteps.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button" aria-expanded={showSteps} onClick={() => setShowSteps((prev) => !prev)}
                className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0 tabular-nums"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M4 12h3l2.5-6 4 12 2.5-6h4" />
                </svg>
                <span>Steps ({props.message.traceSteps.length})</span>
              </button>
            </>
          )}
          {badgeText && <><span aria-hidden="true">·</span><span className={`font-medium tabular-nums ${badgeColor}`}>{badgeText}</span></>}
        </div>

        {props.isStreaming && !isUser && (
          <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 tabular-nums">
            {runningAttemptStep ? runningAttemptStep.label : 'Working...'}
          </span>
        )}
      </div>

      {showSteps && props.message.traceSteps.length > 0 && (
        <div className="mb-3 divide-y divide-slate-100 dark:divide-[#252A41] rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50/70 dark:bg-[#181B2C]/70 px-3 py-1 text-xs">
          {props.message.traceSteps.map((step, idx) => (
            <div key={`${step.id}-${idx}`} className="py-2 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">{idx + 1}. {step.label}</span>
                {typeof step.durationMs === 'number' && <span className="font-mono text-[11px] text-slate-500 tabular-nums">{step.durationMs}ms</span>}
              </div>
              <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-words">{step.detail}</p>
            </div>
          ))}
        </div>
      )}

      {props.message.content ? (
        <RenderMessageProse content={props.message.content} />
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
          {runningAttemptStep ? `${runningAttemptStep.label}...` : 'Thinking...'}
        </p>
      )}

      {report && report.issues.length > 0 && (
        <div className="mt-3 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {report.verdict === 'failed'
                ? `Failed (${report.attemptsUsed ?? 10}/${report.maxAttempts ?? 10})`
                : report.hallucinationDetected
                  ? `Corrected (${report.attemptsUsed ?? 1}/${report.maxAttempts ?? 10})`
                  : 'Note'}
            </span>
            {props.message.localDraft && report.hallucinationDetected && (
              <button
                type="button"
                onClick={() => setShowLocalDraft((v) => !v)}
                className="text-indigo-600 dark:text-indigo-400 underline"
              >
                {showLocalDraft ? 'Hide' : 'Draft'}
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
          onApprove={(prop, code) => props.onApproveToolProposal(props.message.id, prop, code)}
          onReject={(propId) => props.onRejectToolProposal(props.message.id, propId)}
        />
      ))}

      {!isUser && props.message.sources.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-100 dark:border-[#252A41] pt-2.5 text-xs">
          {props.message.sources.map((source, idx) => (
            <a
              key={source.url} href={source.url} target="_blank" rel="noopener noreferrer"
              className="text-slate-600 dark:text-slate-300 underline decoration-slate-300 dark:decoration-slate-700 underline-offset-2 hover:text-indigo-600 dark:hover:text-indigo-400"
            >
              {idx + 1}. {source.title}
            </a>
          ))}
        </div>
      )}

      <RenderMessageActions
        message={props.message} isStreaming={props.isStreaming}
        onEditPrompt={props.onEditPrompt} onRegenerateReply={props.onRegenerateReply}
      />
    </article>
  );
  },
  (prev, next) => prev.message === next.message && prev.isStreaming === next.isStreaming
);

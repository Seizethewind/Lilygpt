import { useState } from 'react';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';
import type { HistoryCategory, TaskRunEntry } from '../historyTypes/historyTypes.ts';

function statusTextClass(verdict: TaskRunEntry['verification_verdict'], outcome: TaskRunEntry['outcome']): string {
  if (outcome === 'failed' || verdict === 'failed' || verdict === 'error') {
    return 'text-red-600 dark:text-red-400';
  }
  if (verdict === 'corrected') return 'text-amber-600 dark:text-amber-400';
  if (verdict === 'verified') return 'text-indigo-600 dark:text-indigo-400';
  return 'text-emerald-700 dark:text-emerald-300';
}

function statusLabel(verdict: TaskRunEntry['verification_verdict'], outcome: TaskRunEntry['outcome']): string {
  if (verdict === 'verified') return 'Verified';
  if (verdict === 'corrected') return 'Corrected';
  if (verdict === 'error' || outcome === 'failed') return 'Error';
  return 'Succeeded';
}

export function RenderHistoryTaskRows(props: {
  category: HistoryCategory;
  rows: TaskRunEntry[];
  onFollowUpPrompt: (text: string) => void;
  onDeleteItem: (category: HistoryCategory, id: string) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="divide-y divide-slate-200 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95">
      {props.rows.map((row) => {
        const isOpen = expandedId === row.id;
        return (
          <div key={row.id} className="px-4 py-3 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {row.prompt_summary}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className={`font-semibold ${statusTextClass(row.verification_verdict, row.outcome)}`}>
                    {statusLabel(row.verification_verdict, row.outcome)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{row.provider}</span>
                  <span aria-hidden="true">·</span>
                  <span>Attempt {row.attempts_used}/{row.max_attempts}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{row.duration_ms}ms</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTimestamp(row.created_at)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => props.onFollowUpPrompt(`Regarding task "${row.prompt_summary}"${row.lesson ? ` (Lesson: ${row.lesson})` : ''}: `)}
                  className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
                >
                  Follow Up
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : row.id)}
                  className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
                >
                  {isOpen ? 'Hide' : 'Details'}
                </button>
                <button
                  type="button"
                  onClick={() => props.onDeleteItem(props.category, row.id)}
                  className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                >
                  Delete
                </button>
              </div>
            </div>
            {isOpen && (
              <div className="border-t border-slate-100 dark:border-[#252A41] pt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {row.tool_names.length > 0 && (
                  <div><span className="font-medium text-slate-800 dark:text-slate-100">Tools:</span> {row.tool_names.join(', ')}</div>
                )}
                {row.error_detail && (
                  <div className="text-red-600 dark:text-red-400"><span className="font-medium">Error:</span> {row.error_detail}</div>
                )}
                {row.issues.length > 0 && (
                  <div><span className="font-medium text-slate-800 dark:text-slate-100">Issues Caught:</span> {row.issues.join(' · ')}</div>
                )}
                {row.lesson && (
                  <div><span className="font-medium text-slate-800 dark:text-slate-100">Learned Lesson:</span> {row.lesson}</div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

import { useState } from 'react';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';
import type { HistoryCategory, TelegramTaskItem } from '../historyTypes/historyTypes.ts';

function statusTextClass(status: TelegramTaskItem['status']): string {
  if (status === 'failed') return 'text-red-600 dark:text-red-400';
  if (status === 'completed') return 'text-emerald-700 dark:text-emerald-300';
  if (status === 'running') return 'text-indigo-600 dark:text-indigo-400';
  return 'text-amber-700 dark:text-amber-300';
}

function statusLabel(status: TelegramTaskItem['status']): string {
  if (status === 'queued') return 'Queued';
  if (status === 'running') return 'Running';
  if (status === 'failed') return 'Failed';
  return 'Completed';
}

function kindLabel(kind: TelegramTaskItem['kind']): string {
  if (kind === 'image_json') return 'Photo to JSON';
  if (kind === 'image') return 'Photo';
  if (kind === 'command') return 'Command';
  return 'Chat';
}

export function RenderHistoryTelegramRows(props: {
  rows: TelegramTaskItem[];
  onFollowUpPrompt: (text: string) => void;
  onDeleteItem: (category: HistoryCategory, id: string) => void;
  onClearFinished?: () => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const hasFinished = props.rows.some((r) => r.status === 'completed' || r.status === 'failed');

  return (
    <div className="space-y-2.5">
      {hasFinished && props.onClearFinished && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={props.onClearFinished}
            className="min-h-[34px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#181B2C] whitespace-nowrap shrink-0"
          >
            Clear Finished
          </button>
        </div>
      )}

      <div className="divide-y divide-slate-200 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95">
        {props.rows.map((row) => {
          const isOpen = expandedId === row.id;
          return (
            <div key={row.id} className="px-4 py-3 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {row.promptSummary}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className={`font-semibold ${statusTextClass(row.status)}`}>{statusLabel(row.status)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{kindLabel(row.kind)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{row.stageLabel}</span>
                    {row.routedVia && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{row.routedVia}</span>
                      </>
                    )}
                    {typeof row.durationMs === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{row.durationMs}ms</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatTimestamp(row.updatedAt)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => props.onFollowUpPrompt(`Follow up on Telegram task "${row.promptSummary}": `)}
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
                    onClick={() => props.onDeleteItem('telegram', row.id)}
                    className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="border-t border-slate-100 dark:border-[#252A41] pt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <div><span className="font-medium text-slate-800 dark:text-slate-100">Task ID:</span> <span className="font-mono">{row.id}</span></div>
                  <div><span className="font-medium text-slate-800 dark:text-slate-100">Stage:</span> {row.stageLabel}</div>
                  {row.errorDetail && (
                    <div className="text-red-600 dark:text-red-400"><span className="font-medium">Error:</span> {row.errorDetail}</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

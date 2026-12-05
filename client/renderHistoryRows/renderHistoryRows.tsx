import { isSafeHttpUrl } from '../extractUrlsFromText/extractUrlsFromText.ts';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';
import type {
  CloudSessionSummary,
  HistoryCategory,
  ResearchEntry,
  TaskRunEntry,
  TelegramTaskItem,
  UrlHistoryEntry,
} from '../historyTypes/historyTypes.ts';
import { RenderHistoryTaskRows } from '../renderHistoryTaskRows/renderHistoryTaskRows.tsx';
import { RenderHistoryTelegramRows } from '../renderHistoryTelegramRows/renderHistoryTelegramRows.tsx';

export function RenderHistoryRows(props: {
  category: HistoryCategory;
  items: unknown[];
  onResumeChat: (sessionId: string) => void;
  onFollowUpPrompt: (text: string) => void;
  onDeleteItem: (category: HistoryCategory, id: string) => void;
  onClearFinishedTelegram?: () => void;
}) {
  if (props.category === 'chats') {
    const rows = props.items as CloudSessionSummary[];
    return (
      <div className="divide-y divide-slate-200 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95">
        {rows.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-[#16192A]/60">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{row.title}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{row.message_count} messages</span>
                {row.last_routed_via && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{row.last_routed_via}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{formatTimestamp(row.updated_at)}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => props.onResumeChat(row.id)}
                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => props.onDeleteItem('chats', row.id)}
                className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap shrink-0"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (props.category === 'research') {
    const rows = props.items as ResearchEntry[];
    return (
      <div className="divide-y divide-slate-200 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95">
        {rows.map((row) => (
          <div key={row.id} className="space-y-2 px-4 py-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{row.query}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{row.provider}</span>
                  <span aria-hidden="true">·</span>
                  <span>{row.sources?.length ?? 0} sources</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTimestamp(row.created_at)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => props.onFollowUpPrompt(`Based on my prior research on "${row.query}":\n${row.summary.slice(0, 500)}\n\nContinue exploring: `)}
                  className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
                >
                  Use in Chat
                </button>
                <button
                  type="button"
                  onClick={() => props.onDeleteItem('research', row.id)}
                  className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                >
                  Delete
                </button>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">{row.summary}</p>
            {Array.isArray(row.sources) && row.sources.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                {row.sources.filter((s) => isSafeHttpUrl(s.url)).slice(0, 4).map((s) => (
                  <a
                    key={s.url}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate max-w-[240px] text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {s.title || s.url}
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (props.category === 'urls') {
    const rows = props.items as UrlHistoryEntry[];
    return (
      <div className="divide-y divide-slate-200 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95">
        {rows.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-[#16192A]/60">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{row.title || row.domain}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="font-mono text-slate-600 dark:text-slate-300">{row.domain}</span>
                <span aria-hidden="true">·</span>
                <span>Cited {row.cite_count}x</span>
                <span aria-hidden="true">·</span>
                <span>{formatTimestamp(row.last_seen_at)}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isSafeHttpUrl(row.display_url) && (
                <a
                  href={row.display_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
                >
                  Open
                </a>
              )}
              <button
                type="button"
                onClick={() => props.onDeleteItem('urls', row.id)}
                className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap shrink-0"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (props.category === 'telegram') {
    return (
      <RenderHistoryTelegramRows
        rows={props.items as TelegramTaskItem[]}
        onFollowUpPrompt={props.onFollowUpPrompt}
        onDeleteItem={props.onDeleteItem}
        onClearFinished={props.onClearFinishedTelegram}
      />
    );
  }

  return (
    <RenderHistoryTaskRows
      category={props.category}
      rows={props.items as TaskRunEntry[]}
      onFollowUpPrompt={props.onFollowUpPrompt}
      onDeleteItem={props.onDeleteItem}
    />
  );
}

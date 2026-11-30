import type { GmailMessagePreview } from '../agentTypes/agentTypes.ts';

function formatEmailDate(rawDate: string): string {
  if (!rawDate.trim()) return '';
  const parsed = Date.parse(rawDate);
  if (Number.isNaN(parsed)) return rawDate.slice(0, 22);
  return new Date(parsed).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function RenderGmailPreviewList(props: {
  totalMatched: number;
  previews: GmailMessagePreview[];
  onToggleItem: (id: string) => void;
  onSelectAll: (selected: boolean) => void;
}) {
  const deselectedCount = props.previews.filter((p) => !p.selected).length;
  const selectedCount = Math.max(0, props.totalMatched - deselectedCount);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="tabular-nums">
          Showing {props.previews.length} of {props.totalMatched} matched · {selectedCount} selected
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => props.onSelectAll(true)}
            className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
          >
            Select all
          </button>
          <button
            type="button"
            onClick={() => props.onSelectAll(false)}
            className="font-medium text-slate-600 dark:text-slate-300 hover:underline whitespace-nowrap shrink-0"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="max-h-72 divide-y divide-slate-100 dark:divide-[#252A41] overflow-auto rounded-xl border border-slate-200 dark:border-[#252A41]">
        {props.previews.map((item) => {
          const formattedDate = formatEmailDate(item.date);
          return (
            <label
              key={item.id}
              className="flex items-start gap-2.5 p-3 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-[#181B2C]/60"
            >
              <input
                type="checkbox"
                checked={item.selected}
                onChange={() => props.onToggleItem(item.id)}
                className="mt-0.5 shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                  {item.subject}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="truncate max-w-[260px]">{item.sender}</span>
                  {formattedDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums whitespace-nowrap shrink-0">{formattedDate}</span>
                    </>
                  )}
                </div>
                {item.snippet && (
                  <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.snippet}
                  </p>
                )}
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}

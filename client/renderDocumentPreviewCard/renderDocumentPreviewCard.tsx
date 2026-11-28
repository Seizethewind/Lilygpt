import type { AttachedDocument } from '../agentTypes/agentTypes.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';

export function RenderDocumentPreviewCard(props: { document: AttachedDocument }) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-4 border-b border-slate-100 dark:border-[#252A41] pb-2.5">
        <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
          {props.document.name}
        </h2>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
          {formatByteSize(props.document.sizeBytes)}
        </span>
      </div>
      {props.document.textContent ? (
        <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap font-mono text-xs leading-6 text-slate-700 dark:text-slate-200">
          {props.document.textContent}
        </pre>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">Binary file</p>
      )}
    </div>
  );
}

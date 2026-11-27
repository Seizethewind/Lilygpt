import type { GroundingSource, TraceStep } from '../agentTypes/agentTypes.ts';

export function RenderTracePanel(props: {
  steps: TraceStep[];
  sources: GroundingSource[];
  title: string;
}) {
  return (
    <section
      aria-label="Reasoning and tool trace"
      className="flex h-full flex-col rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-5"
    >
      <div className="border-b border-slate-100 dark:border-[#252A41] pb-3">
        <h2 className="font-editorial text-lg font-semibold text-slate-900 dark:text-white">
          Reasoning & Tool Trace
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{props.title}</p>
      </div>

      <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
        {props.steps.length === 0 ? (
          <p className="py-8 text-sm text-slate-500 dark:text-slate-400">
            Send a prompt to inspect step-by-step reasoning, web search queries, and tool calls.
          </p>
        ) : (
          props.steps.map((step, index) => {
            const statusColor =
              step.status === 'completed'
                ? 'text-emerald-700 dark:text-emerald-400'
                : step.status === 'error'
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-amber-700 dark:text-amber-400';

            const statusLabel =
              step.status === 'completed'
                ? 'Completed'
                : step.status === 'error'
                  ? 'Error'
                  : 'Running';

            return (
              <div
                key={`${step.id}-${index}`}
                className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50/80 dark:bg-[#181B2C]/80 p-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {index + 1}. {step.label}
                  </span>
                  <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                    {typeof step.durationMs === 'number' && (
                      <span className="text-slate-500 dark:text-slate-400">{step.durationMs}ms</span>
                    )}
                    <span className={statusColor}>{statusLabel}</span>
                  </div>
                </div>
                <p className="mt-1.5 font-mono text-xs leading-relaxed text-slate-600 dark:text-slate-300 break-words">
                  {step.detail}
                </p>
              </div>
            );
          })
        )}

        {props.sources.length > 0 && (
          <div className="border-t border-slate-200 dark:border-[#252A41] pt-4">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Grounding Sources ({props.sources.length})
            </h3>
            <ul className="mt-2 space-y-1.5">
              {props.sources.map((source) => (
                <li key={source.url} className="text-xs">
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-600 dark:text-indigo-400 underline decoration-indigo-300 dark:decoration-indigo-700 underline-offset-2 hover:text-indigo-800 dark:hover:text-indigo-300 break-all"
                  >
                    {source.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

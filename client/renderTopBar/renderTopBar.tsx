import type { WorkspaceTab } from '../agentTypes/agentTypes.ts';

export function RenderTopBar(props: {
  activeTab: WorkspaceTab;
  toolCount: number;
  documentCount: number;
  traceCount: number;
  onSelectTab: (tab: WorkspaceTab) => void;
  onCreateSession: () => void;
  onToggleSidebar: () => void;
}) {
  const tabClass = (tab: WorkspaceTab) =>
    `border-b-2 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
      props.activeTab === tab
        ? 'border-indigo-600 text-slate-950 dark:border-indigo-400 dark:text-white'
        : 'border-transparent text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
    }`;

  return (
    <header className="sticky top-0 z-30 flex h-[52px] md:h-auto items-center justify-between gap-4 md:gap-8 border-b border-slate-200/80 dark:border-[#252A41] bg-white/85 dark:bg-[#0D0F1A]/85 backdrop-blur-md px-3 sm:px-5 md:py-3">
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={props.onToggleSidebar}
          aria-label="Open session history"
          className="md:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
        >
          History
        </button>
        <span className="font-editorial text-xl font-semibold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0">
          Lilygpt
        </span>
      </div>

      <nav aria-label="Workspace views" className="hidden md:flex items-center gap-6">
        <button type="button" onClick={() => props.onSelectTab('workspace')} className={tabClass('workspace')}>
          Workspace
        </button>
        <button type="button" onClick={() => props.onSelectTab('tools')} className={tabClass('tools')}>
          Tools ({props.toolCount})
        </button>
        <button type="button" onClick={() => props.onSelectTab('documents')} className={tabClass('documents')}>
          Documents ({props.documentCount})
        </button>
        <button type="button" onClick={() => props.onSelectTab('trace')} className={tabClass('trace')}>
          Trace ({props.traceCount})
        </button>
        <button type="button" onClick={() => props.onSelectTab('settings')} className={tabClass('settings')}>
          Settings
        </button>
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => props.onSelectTab('settings')}
          aria-label="Open settings"
          className="md:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238]"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33h0a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h0a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82v0a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={props.onCreateSession}
          className="min-h-[40px] md:min-h-0 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 sm:px-4 py-2 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0"
        >
          New Session
        </button>
      </div>
    </header>
  );
}

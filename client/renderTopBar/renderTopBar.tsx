import type { WorkspaceTab } from '../agentTypes/agentTypes.ts';
import { RenderPWAInstallButton } from '../renderPWAInstallPrompt/renderPWAInstallPrompt.tsx';

export function RenderTopBar(props: {
  activeTab: WorkspaceTab;
  toolCount: number;
  documentCount: number;
  canInstallPwa: boolean;
  showIosInstallGuide: boolean;
  onPromptInstallPwa: () => void;
  onCloseIosInstallGuide: () => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onCreateSession: () => void;
  onToggleSidebar: () => void;
}) {
  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    count?: number;
    iconPath: string;
  }> = [
    {
      id: 'workspace',
      label: 'Chat',
      iconPath: 'M4 6a2 2 0 012-2h12a2 2 0 012 2v8a2 2 0 01-2 2H9l-5 4V6z',
    },
    {
      id: 'documents',
      label: 'Files',
      count: props.documentCount,
      iconPath: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6',
    },
    {
      id: 'tools',
      label: 'Tools',
      count: props.toolCount,
      iconPath: 'M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z',
    },
    {
      id: 'history',
      label: 'History',
      iconPath: 'M3 12a9 9 0 103-6.7L3 8 M3 3v5h5 M12 7v5l3 2',
    },
    {
      id: 'settings',
      label: 'Settings',
      iconPath: 'M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33h0a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h0a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82v0a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z',
    },
  ];

  return (
    <header className="sticky top-0 z-30 flex h-[52px] md:h-14 items-center justify-between gap-4 md:gap-8 border-b border-slate-200/80 dark:border-[#252A41] bg-white/85 dark:bg-[#0D0F1A]/85 backdrop-blur-md px-3 sm:px-5">
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={props.onToggleSidebar}
          aria-label="Open history"
          className="md:hidden inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h10" />
          </svg>
          <span>History</span>
        </button>
        <span className="text-lg font-semibold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0">
          Lilygpt
        </span>
      </div>

      <nav aria-label="Workspace views" className="hidden md:flex items-center gap-6">
        {navItems.map((item) => {
          const isActive = props.activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => props.onSelectTab(item.id)}
              className={`inline-flex items-center gap-1.5 border-b-2 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-indigo-600 text-slate-950 dark:border-indigo-400 dark:text-white'
                  : 'border-transparent text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                <path d={item.iconPath} />
              </svg>
              <span className="tabular-nums">
                {item.label}
                {typeof item.count === 'number' && item.count > 0 ? ` (${item.count})` : ''}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        <RenderPWAInstallButton
          canInstall={props.canInstallPwa}
          showIosGuide={props.showIosInstallGuide}
          onPromptInstall={props.onPromptInstallPwa}
          onCloseIosGuide={props.onCloseIosInstallGuide}
        />
        <button
          type="button"
          onClick={props.onCreateSession}
          className="inline-flex min-h-[40px] md:min-h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500 active:scale-[0.98] whitespace-nowrap shrink-0"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>New</span>
        </button>
      </div>
    </header>
  );
}

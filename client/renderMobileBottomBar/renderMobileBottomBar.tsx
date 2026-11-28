import type { WorkspaceTab } from '../agentTypes/agentTypes.ts';

export function RenderMobileBottomBar(props: {
  activeTab: WorkspaceTab;
  toolCount: number;
  documentCount: number;
  onSelectTab: (tab: WorkspaceTab) => void;
}) {
  const items: Array<{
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
      id: 'settings',
      label: 'Settings',
      iconPath: 'M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33h0a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h0a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82v0a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z',
    },
    {
      id: 'settings',
      label: 'Secrets',
      iconPath: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
    },
  ];

  return (
    <nav
      aria-label="Mobile workspace navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/80 dark:border-[#252A41] bg-white/90 dark:bg-[#0D0F1A]/90 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-16 items-center">
        {items.map((item) => {
          const isActive = props.activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => props.onSelectTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d={item.iconPath} />
              </svg>
              <span className="text-[11px] font-medium tracking-tight tabular-nums">
                {item.label}
                {typeof item.count === 'number' && item.count > 0 ? ` (${item.count})` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

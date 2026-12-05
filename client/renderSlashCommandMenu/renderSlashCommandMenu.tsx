import { SLASH_COMMAND_CATALOG, type SlashCommandEntry } from '../parseSlashCommand/parseSlashCommand.ts';

export function filterSlashCommands(prompt: string): SlashCommandEntry[] {
  const trimmed = prompt.trimStart();
  if (!trimmed.startsWith('/') || trimmed.includes('\n')) return [];
  const parts = trimmed.split(/\s+/);
  const first = (parts[0] ?? '').toLowerCase();
  const hasSub = first === '/mail' || first === '/delete' || first === '/mcp' || first === '/telegram';
  if ((!hasSub && parts.length > 1) || (hasSub && parts.length > 2) || trimmed.includes(':')) {
    return [];
  }
  const query = parts.slice(0, hasSub ? 2 : 1).join(' ').toLowerCase();
  return SLASH_COMMAND_CATALOG.filter((item) => item.command.toLowerCase().startsWith(query));
}

export function handleSlashComposerKeyDown(params: {
  key: string;
  shiftKey: boolean;
  prompt: string;
  items: SlashCommandEntry[];
  activeIndex: number;
  isStreaming: boolean;
  onPreventDefault: () => void;
  onChangeIndex: (next: number) => void;
  onDismiss: () => void;
  onSelect: (template: string) => void;
  onSubmit: () => void;
}): void {
  const { items, activeIndex, key, shiftKey, prompt } = params;
  if (items.length > 0) {
    if (key === 'ArrowDown') { params.onPreventDefault(); params.onChangeIndex((activeIndex + 1) % items.length); return; }
    if (key === 'ArrowUp') { params.onPreventDefault(); params.onChangeIndex((activeIndex - 1 + items.length) % items.length); return; }
    if (key === 'Escape') { params.onPreventDefault(); params.onDismiss(); return; }
    if (key === 'Tab') { params.onPreventDefault(); params.onSelect(items[activeIndex].template); return; }
  }
  if (key === 'Enter' && !shiftKey) {
    params.onPreventDefault();
    const trimmed = prompt.trim().toLowerCase();
    if (items.length > 0 && (trimmed === '/' || trimmed === '/mail' || trimmed === '/delete' || trimmed === '/mcp' || trimmed === '/telegram')) {
      params.onSelect(items[activeIndex].template);
      return;
    }
    if (!params.isStreaming && prompt.trim()) params.onSubmit();
  }
}

export function RenderSlashCommandMenu(props: {
  items: SlashCommandEntry[];
  activeIndex: number;
  onSelect: (template: string) => void;
}) {
  if (props.items.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Slash commands"
      className="absolute bottom-full left-0 right-0 z-20 mb-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] p-1.5 shadow-sm"
    >
      <div className="flex items-center justify-between px-2.5 py-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Commands</span>
        <span>Tab or click to insert · Esc to close</span>
      </div>
      <div className="divide-y divide-slate-100 dark:divide-[#1E2238]">
        {props.items.map((item, index) => {
          const isActive = index === props.activeIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={isActive}
              onMouseDown={(e) => {
                e.preventDefault();
                props.onSelect(item.template);
              }}
              className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                isActive
                  ? 'bg-indigo-50/90 text-slate-900 dark:bg-indigo-950/50 dark:text-slate-100'
                  : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-[#181B2C]'
              }`}
            >
              <span className="font-mono text-xs font-medium text-indigo-700 dark:text-indigo-300 whitespace-nowrap shrink-0">
                {item.command}
              </span>
              <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                {item.summary}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

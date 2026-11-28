import { useState } from 'react';
import type { AgentSession } from '../agentTypes/agentTypes.ts';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';

export function RenderSessionSidebar(props: {
  sessions: AgentSession[];
  activeSessionId: string;
  isOpenMobile: boolean;
  onSelectSession: (id: string) => void;
  onRenameSession: (id: string, title: string) => void;
  onDeleteSession: (id: string) => void;
  onCloseMobile: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const filtered = props.sessions.filter((session) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      session.title.toLowerCase().includes(q) ||
      session.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  });

  const commitRename = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) props.onRenameSession(id, trimmed);
    setEditingId(null);
  };

  return (
    <>
      {props.isOpenMobile && (
        <div
          aria-hidden="true"
          onClick={props.onCloseMobile}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
        />
      )}

      <aside
        className={`${
          props.isOpenMobile ? 'fixed inset-y-0 left-0 z-50 flex shadow-2xl' : 'hidden'
        } md:static md:z-auto md:flex md:shadow-none w-[280px] md:w-[252px] shrink-0 flex-col border-r border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F]`}
        aria-label="Session history"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-[#252A41] px-3.5 py-3">
          <div className="relative flex-1">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              aria-label="Search chats"
              className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-indigo-500 dark:focus:border-indigo-400 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={props.onCloseMobile}
            aria-label="Close history"
            className="md:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#181B2C]"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {filtered.length === 0 ? (
            <p className="px-2 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No chats found
            </p>
          ) : (
            filtered.map((session) => {
              const isActive = session.id === props.activeSessionId;
              const isEditing = editingId === session.id;

              return (
                <div
                  key={session.id}
                  className={`group rounded-xl border px-3 py-2 transition-colors ${
                    isActive
                      ? 'border-indigo-300/80 dark:border-indigo-500/40 bg-indigo-50/60 dark:bg-indigo-950/30'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-[#181B2C]'
                  }`}
                >
                  {isEditing ? (
                    <input
                      type="text"
                      value={draftTitle}
                      autoFocus
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onBlur={() => commitRename(session.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(session.id);
                        else if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="w-full rounded border border-indigo-300 dark:border-indigo-500/50 bg-white dark:bg-[#0D0F1A] px-2 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        props.onSelectSession(session.id);
                        props.onCloseMobile();
                      }}
                      className="w-full min-h-[38px] text-left"
                    >
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {session.title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{session.messages.length}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTimestamp(session.updatedAt)}</span>
                      </div>
                    </button>
                  )}

                  {!isEditing && (
                    <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500 md:opacity-0 transition-opacity md:group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(session.id);
                          setDraftTitle(session.title);
                        }}
                        className="hover:text-slate-900 dark:hover:text-slate-200 whitespace-nowrap shrink-0"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onDeleteSession(session.id)}
                        className="hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </>
  );
}

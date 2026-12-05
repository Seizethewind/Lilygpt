import { useState } from 'react';
import type { GoogleAccountState, WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';
import { useCalendarTasksData } from '../useCalendarTasksData/useCalendarTasksData.ts';

export function RenderCalendarTasksPanel(props: {
  account: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onGoogleSignIn: () => Promise<string | null>;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
}) {
  const { events, tasks, loading, errorText, loadAgenda, confirmCreateEvent, confirmCreateTask, confirmCompleteTask } =
    useCalendarTasksData(props);
  const [eventTitle, setEventTitle] = useState('');
  const [eventStart, setEventStart] = useState(() => new Date().toISOString().slice(0, 16));
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    confirmCreateEvent(eventTitle.trim(), new Date(eventStart).toISOString(), () => setEventTitle(''));
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    confirmCreateTask(taskTitle.trim(), taskDue.trim() || undefined, () => {
      setTaskTitle('');
      setTaskDue('');
    });
  };

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-[#252A41] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Agenda & Google Tasks</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upcoming schedule and open to-dos (writes always ask confirmation first).
          </p>
        </div>
        {props.account.hasToken ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => { void loadAgenda(); }}
            className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => { void props.onGoogleSignIn(); }}
            className="min-h-[36px] rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            Connect Google
          </button>
        )}
      </div>

      {errorText && (
        <p className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {errorText}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 tabular-nums">
            Upcoming Events ({events.length})
          </h3>
          <form onSubmit={handleAddEvent} className="flex flex-wrap gap-1.5">
            <input
              type="text"
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="New event title"
              className="flex-1 min-w-[130px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
            <input
              type="datetime-local"
              value={eventStart}
              onChange={(e) => setEventStart(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
            />
            <button
              type="submit"
              disabled={!props.account.hasToken || !eventTitle.trim()}
              className="min-h-[34px] rounded-lg bg-indigo-600 px-2.5 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Add
            </button>
          </form>

          {events.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">No upcoming events found.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#252A41] text-xs">
              {events.map((ev) => (
                <li key={ev.id} className="py-2 flex items-baseline justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">{ev.summary}</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {ev.start.includes('T')
                      ? new Date(ev.start).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                      : ev.start}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 tabular-nums">
            Google Tasks ({tasks.length})
          </h3>
          <form onSubmit={handleAddTask} className="flex flex-wrap gap-1.5">
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="New task title"
              className="flex-1 min-w-[130px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
            <input
              type="date"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
            />
            <button
              type="submit"
              disabled={!props.account.hasToken || !taskTitle.trim()}
              className="min-h-[34px] rounded-lg bg-indigo-600 px-2.5 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Add
            </button>
          </form>

          {tasks.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">No open tasks found.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#252A41] text-xs">
              {tasks.map((tk) => (
                <li key={tk.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-800 dark:text-slate-100 truncate">{tk.title}</span>
                  <button
                    type="button"
                    onClick={() => confirmCompleteTask(tk)}
                    className="min-h-[30px] rounded-md border border-slate-200 dark:border-[#252A41] px-2 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
                  >
                    Done
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

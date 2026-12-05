import { useState } from 'react';
import type { RoutineCadence, ScheduledRoutine } from '../assistantSuiteTypes/assistantSuiteTypes.ts';

export function RenderRoutinesPanel(props: {
  routines: ScheduledRoutine[];
  runningId: string | null;
  errorText: string | null;
  onToggleRoutine: (id: string) => void;
  onToggleDigestEmail: (id: string) => void;
  onToggleDigestTelegram: (id: string) => void;
  onRunRoutine: (routine: ScheduledRoutine) => void;
  onAddRoutine: (title: string, cadence: RoutineCadence, prompt: string) => void;
  onDeleteRoutine: (id: string) => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [cadence, setCadence] = useState<RoutineCadence>('daily');
  const [prompt, setPrompt] = useState('');
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const requestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !prompt.trim()) return;
    props.onAddRoutine(title.trim(), cadence, prompt.trim());
    setTitle('');
    setPrompt('');
    setShowAdd(false);
  };

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-[#252A41] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Scheduled Routines</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Runs automatically when you open Lilygpt while signed in, or manually via Run Now.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {notifPerm === 'default' && (
            <button
              type="button"
              onClick={requestNotifications}
              className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              Enable Alerts
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="min-h-[36px] rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
          >
            {showAdd ? 'Close' : 'Add Routine'}
          </button>
        </div>
      </div>

      {props.errorText && (
        <p className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          {props.errorText}
        </p>
      )}

      {showAdd && (
        <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] p-3 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Routine title"
              className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <select
              value={cadence}
              onChange={(e) => setCadence(e.target.value as RoutineCadence)}
              className="rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Prompt for Lilygpt to execute..."
            className="w-full rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!title.trim() || !prompt.trim()}
              className="min-h-[36px] rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Save Routine
            </button>
          </div>
        </form>
      )}

      <div className="divide-y divide-slate-100 dark:divide-[#252A41]">
        {props.routines.map((r) => (
          <div key={r.id} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                <span className="truncate">{r.title}</span>
                <span className="text-slate-400">·</span>
                <span className="capitalize text-slate-500 dark:text-slate-400">{r.cadence}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.lastSummary || r.prompt}</p>
              {r.lastRunAt && (
                <p className="text-[11px] text-slate-400 tabular-nums">
                  Last run: {new Date(r.lastRunAt).toLocaleString()}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => props.onToggleDigestTelegram(r.id)}
                className={`min-h-[36px] rounded-lg border px-2.5 text-xs whitespace-nowrap shrink-0 ${
                  (r.sendTelegramDigest ?? true)
                    ? 'border-indigo-400/50 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-[#252A41] text-slate-600 dark:text-slate-300'
                }`}
              >
                {(r.sendTelegramDigest ?? true) ? 'Telegram: On' : 'Telegram: Off'}
              </button>
              <button
                type="button"
                onClick={() => props.onToggleDigestEmail(r.id)}
                className={`min-h-[36px] rounded-lg border px-2.5 text-xs whitespace-nowrap shrink-0 ${
                  r.sendEmailDigest
                    ? 'border-indigo-400/50 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-[#252A41] text-slate-600 dark:text-slate-300'
                }`}
              >
                {r.sendEmailDigest ? 'Email: On' : 'Email: Off'}
              </button>
              <button
                type="button"
                onClick={() => props.onToggleRoutine(r.id)}
                className={`min-h-[36px] rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  r.enabled
                    ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-[#252A41] text-slate-600 dark:text-slate-400'
                }`}
              >
                {r.enabled ? 'Auto: On' : 'Auto: Off'}
              </button>
              <button
                type="button"
                disabled={props.runningId === r.id}
                onClick={() => props.onRunRoutine(r)}
                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-3 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {props.runningId === r.id ? 'Running…' : 'Run Now'}
              </button>
              {r.kind === 'custom_prompt' && (
                <button
                  type="button"
                  onClick={() => props.onDeleteRoutine(r.id)}
                  className="min-h-[36px] px-2 text-xs text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

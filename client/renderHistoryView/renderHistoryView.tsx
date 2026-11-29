import { useCallback, useEffect, useState } from 'react';
import { formatTimestamp } from '../formatTimestamp/formatTimestamp.ts';
import { deleteHistoryItem, fetchHistoryCategory } from '../historyApiService/historyApiService.ts';
import type { HistoryCategory, SupabaseSyncStatus } from '../historyTypes/historyTypes.ts';
import { RenderHistoryRows } from '../renderHistoryRows/renderHistoryRows.tsx';

const CATEGORIES: Array<{ id: HistoryCategory; label: string }> = [
  { id: 'chats', label: 'Chats' },
  { id: 'successful', label: 'Successful' },
  { id: 'errors', label: 'Errors' },
  { id: 'verified', label: 'Verified' },
  { id: 'research', label: 'Research' },
  { id: 'urls', label: 'URLs' },
];

const EMPTY_DESCRIPTIONS: Record<HistoryCategory, string> = {
  chats: 'Saved conversations sync here automatically across devices once Supabase is connected.',
  successful: 'Completed tool executions and task turns appear here with runtime telemetry.',
  errors: 'Failed tool runs and verification errors are captured here so Lilygpt avoids repeating them.',
  verified: 'Turns audited and verified or corrected by the fact-check loop appear here.',
  research: 'Web-grounded research briefs and cited takeaways are indexed here for future recall.',
  urls: 'Every source URL cited or shared in chat is deduplicated and counted here.',
};

export function RenderHistoryView(props: {
  syncStatus: SupabaseSyncStatus;
  onSyncNow: () => Promise<void>;
  onResumeChat: (sessionId: string) => void;
  onFollowUpPrompt: (text: string) => void;
  onStartNewChat: () => void;
}) {
  const [category, setCategory] = useState<HistoryCategory>('chats');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [items, setItems] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 220);
    return () => clearTimeout(timer);
  }, [query]);

  const loadCategory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchHistoryCategory(category, debouncedQuery);
      setItems(res.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load history.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [category, debouncedQuery]);

  useEffect(() => {
    loadCategory();
  }, [loadCategory]);

  const handleDelete = async (cat: HistoryCategory, id: string) => {
    try {
      await deleteHistoryItem(cat, id);
      setItems((prev) => prev.filter((item) => (item as { id?: string }).id !== id));
      await props.onSyncNow();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const counts = props.syncStatus.counts;

  return (
    <section className="mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-[#252A41] pb-3.5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">History</h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {!props.syncStatus.configured
              ? 'Supabase unconfigured · Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on server'
              : props.syncStatus.syncState === 'syncing'
                ? 'Syncing workspace history...'
                : `Cloud synced · ${counts?.memories ?? 0} recall memories${props.syncStatus.lastSyncedAt ? ` · ${formatTimestamp(props.syncStatus.lastSyncedAt)}` : ''}`}
          </p>
        </div>
        <button
          type="button"
          disabled={props.syncStatus.syncState === 'syncing'}
          onClick={() => { props.onSyncNow().then(() => loadCategory()); }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#16192A] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2238] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <span>{props.syncStatus.syncState === 'syncing' ? 'Syncing...' : 'Sync Now'}</span>
        </button>
      </header>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div role="tablist" aria-label="History categories" className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((tab) => {
            const active = category === tab.id;
            const count = counts ? counts[tab.id] : undefined;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium transition-colors tabular-nums whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#181B2C]'
                }`}
              >
                {tab.label}{typeof count === 'number' ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Filter ${category}...`}
            aria-label="Filter history entries"
            className="w-full sm:w-56 min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] px-2.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/20 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={loadCategory} className="font-semibold underline whitespace-nowrap shrink-0">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="divide-y divide-slate-200 dark:divide-[#252A41] rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="px-4 py-3.5 space-y-2 animate-pulse">
              <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-[#252A41]" />
              <div className="h-2.5 w-1/3 rounded bg-slate-100 dark:bg-[#1B2034]" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 px-6 py-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
            {debouncedQuery ? `No ${category} entries match "${debouncedQuery}".` : `No ${category} history recorded yet.`}
          </p>
          <p className="mx-auto max-w-md text-xs text-slate-500 dark:text-slate-400">
            {EMPTY_DESCRIPTIONS[category]}
          </p>
          <button
            type="button"
            onClick={debouncedQuery ? () => setQuery('') : props.onStartNewChat}
            className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-4 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
          >
            {debouncedQuery ? 'Reset Filter' : 'Start a Chat'}
          </button>
        </div>
      ) : (
        <RenderHistoryRows
          category={category}
          items={items}
          onResumeChat={props.onResumeChat}
          onFollowUpPrompt={props.onFollowUpPrompt}
          onDeleteItem={handleDelete}
        />
      )}
    </section>
  );
}

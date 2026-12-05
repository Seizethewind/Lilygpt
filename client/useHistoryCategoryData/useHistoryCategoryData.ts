import { useCallback, useEffect, useState } from 'react';
import { deleteHistoryItem, fetchHistoryCategory } from '../historyApiService/historyApiService.ts';
import type { HistoryCategory, TelegramTaskItem } from '../historyTypes/historyTypes.ts';
import {
  clearFinishedTelegramTasks,
  deleteTelegramTask,
  fetchTelegramTasks,
} from '../telegram/telegramService.ts';

function matchesTelegramQuery(task: TelegramTaskItem, q: string): boolean {
  if (!q) return true;
  const hay = [task.promptSummary, task.stageLabel, task.status, task.kind, task.routedVia ?? '', task.errorDetail ?? '']
    .join(' ')
    .toLowerCase();
  return hay.includes(q.toLowerCase());
}

export function useHistoryCategoryData(
  category: HistoryCategory,
  debouncedQuery: string,
  onSyncNow: () => Promise<void>
) {
  const [items, setItems] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCategory = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      if (category === 'telegram') {
        const tasks = await fetchTelegramTasks();
        setItems(tasks.filter((t) => matchesTelegramQuery(t, debouncedQuery)));
      } else {
        const res = await fetchHistoryCategory(category, debouncedQuery);
        setItems(res.items ?? []);
      }
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to load history.');
        setItems([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [category, debouncedQuery]);

  useEffect(() => {
    void loadCategory(false);
  }, [loadCategory]);

  const hasActiveTelegramTask =
    category === 'telegram' &&
    (items as TelegramTaskItem[]).some((t) => t.status === 'queued' || t.status === 'running');

  useEffect(() => {
    if (!hasActiveTelegramTask) return;
    const timer = setInterval(() => {
      void loadCategory(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [hasActiveTelegramTask, loadCategory]);

  const handleDelete = async (cat: HistoryCategory, id: string) => {
    try {
      if (cat === 'telegram') {
        const remaining = await deleteTelegramTask(id);
        setItems(remaining.filter((t) => matchesTelegramQuery(t, debouncedQuery)));
        return;
      }
      await deleteHistoryItem(cat, id);
      setItems((prev) => prev.filter((item) => (item as { id?: string }).id !== id));
      await onSyncNow();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleClearFinishedTelegram = async () => {
    try {
      const remaining = await clearFinishedTelegramTasks();
      setItems(remaining.filter((t) => matchesTelegramQuery(t, debouncedQuery)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear finished Telegram tasks.');
    }
  };

  return {
    items,
    loading,
    error,
    hasActiveTelegramTask,
    loadCategory: () => loadCategory(false),
    handleDelete,
    handleClearFinishedTelegram,
  };
}

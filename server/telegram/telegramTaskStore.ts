import { providerPoolState } from '../providerPoolState/providerPoolState.ts';

export type TelegramTaskStatus = 'queued' | 'running' | 'completed' | 'failed';
export type TelegramTaskKind = 'chat' | 'image' | 'image_json' | 'command';

export interface TelegramBackgroundTask {
  id: string;
  uid: string;
  chatId: string;
  updateId?: number;
  kind: TelegramTaskKind;
  status: TelegramTaskStatus;
  stageLabel: string;
  promptSummary: string;
  routedVia?: 'router' | 'gemini' | 'command';
  progressMessageId?: number;
  durationMs?: number;
  errorDetail?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

const MAX_TASKS_PER_USER = 30;
const MAX_SEEN_UPDATES = 250;
const MEMORY_TASKS = new Map<string, TelegramBackgroundTask[]>();
const MEMORY_SEEN_UPDATES: number[] = [];
const CHAT_CHAINS = new Map<string, Promise<void>>();
const CHAT_ACTIVE_COUNT = new Map<string, number>();
const TASK_WRITE_CHAINS = new Map<string, Promise<void>>();

const tasksKvKey = (uid: string) => `telegram-tasks-v1:${uid}`;
const seenKvKey = 'telegram-seen-updates-v1';

function serializeUserTaskWrite<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  const prev = TASK_WRITE_CHAINS.get(uid) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  const tail = next.then(() => undefined, () => undefined);
  TASK_WRITE_CHAINS.set(uid, tail);
  void tail.finally(() => {
    if (TASK_WRITE_CHAINS.get(uid) === tail) TASK_WRITE_CHAINS.delete(uid);
  });
  return next;
}

export function resetTelegramTaskTestState(): void {
  MEMORY_TASKS.clear();
  MEMORY_SEEN_UPDATES.splice(0, MEMORY_SEEN_UPDATES.length);
  CHAT_CHAINS.clear();
  CHAT_ACTIVE_COUNT.clear();
  TASK_WRITE_CHAINS.clear();
}

export async function claimTelegramUpdateId(updateId?: number): Promise<boolean> {
  if (typeof updateId !== 'number' || !Number.isFinite(updateId)) return true;
  if (MEMORY_SEEN_UPDATES.includes(updateId)) return false;

  const kv = providerPoolState.kv;
  let seen = [...MEMORY_SEEN_UPDATES];
  if (kv) {
    try {
      const stored = await kv.get(seenKvKey, 'json');
      if (Array.isArray(stored)) {
        const numeric = stored.filter((n): n is number => typeof n === 'number');
        if (numeric.includes(updateId)) {
          MEMORY_SEEN_UPDATES.push(updateId);
          return false;
        }
        seen = numeric;
      }
    } catch {
      // Fall back to in-memory dedupe list.
    }
  }

  seen.push(updateId);
  const capped = seen.slice(-MAX_SEEN_UPDATES);
  MEMORY_SEEN_UPDATES.splice(0, MEMORY_SEEN_UPDATES.length, ...capped);
  if (kv) {
    await kv.put(seenKvKey, JSON.stringify(capped)).catch(() => {});
  }
  return true;
}

export function isChatQueueBusy(chatId: string): boolean {
  return (CHAT_ACTIVE_COUNT.get(chatId) ?? 0) > 0;
}

export function enqueueChatTask(chatId: string, fn: () => Promise<void>): Promise<void> {
  const prev = CHAT_CHAINS.get(chatId) ?? Promise.resolve();
  CHAT_ACTIVE_COUNT.set(chatId, (CHAT_ACTIVE_COUNT.get(chatId) ?? 0) + 1);

  const next = prev
    .catch(() => {})
    .then(fn)
    .finally(() => {
      const remaining = Math.max(0, (CHAT_ACTIVE_COUNT.get(chatId) ?? 1) - 1);
      if (remaining === 0) {
        CHAT_ACTIVE_COUNT.delete(chatId);
        if (CHAT_CHAINS.get(chatId) === next) CHAT_CHAINS.delete(chatId);
      } else {
        CHAT_ACTIVE_COUNT.set(chatId, remaining);
      }
    });

  CHAT_CHAINS.set(chatId, next);
  return next;
}

export async function loadTelegramTasks(uid: string): Promise<TelegramBackgroundTask[]> {
  const kv = providerPoolState.kv;
  if (kv) {
    try {
      const raw = await kv.get(tasksKvKey(uid), 'json');
      if (Array.isArray(raw)) {
        const list = raw as TelegramBackgroundTask[];
        MEMORY_TASKS.set(uid, list);
        return list;
      }
    } catch {
      // Fall back to in-memory tasks when KV read fails.
    }
  }
  return MEMORY_TASKS.get(uid) ?? [];
}

export function upsertTelegramTask(task: TelegramBackgroundTask): Promise<void> {
  return serializeUserTaskWrite(task.uid, async () => {
    const existing = await loadTelegramTasks(task.uid);
    const filtered = existing.filter((item) => item.id !== task.id);
    const next = [task, ...filtered].slice(0, MAX_TASKS_PER_USER);
    MEMORY_TASKS.set(task.uid, next);
    const kv = providerPoolState.kv;
    if (kv) {
      await kv.put(tasksKvKey(task.uid), JSON.stringify(next)).catch(() => {});
    }
  });
}

export function deleteTelegramTask(uid: string, taskId: string): Promise<boolean> {
  return serializeUserTaskWrite(uid, async () => {
    const existing = await loadTelegramTasks(uid);
    const next = existing.filter((item) => item.id !== taskId);
    if (next.length === existing.length) return false;
    MEMORY_TASKS.set(uid, next);
    const kv = providerPoolState.kv;
    if (kv) {
      await kv.put(tasksKvKey(uid), JSON.stringify(next)).catch(() => {});
    }
    return true;
  });
}

export function clearFinishedTelegramTasks(uid: string): Promise<number> {
  return serializeUserTaskWrite(uid, async () => {
    const existing = await loadTelegramTasks(uid);
    const activeOnly = existing.filter((item) => item.status === 'queued' || item.status === 'running');
    const removed = existing.length - activeOnly.length;
    MEMORY_TASKS.set(uid, activeOnly);
    const kv = providerPoolState.kv;
    if (kv) {
      await kv.put(tasksKvKey(uid), JSON.stringify(activeOnly)).catch(() => {});
    }
    return removed;
  });
}

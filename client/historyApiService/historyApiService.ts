import type { AgentSession } from '../agentTypes/agentTypes.ts';
import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';
import type {
  HistoryCategory,
  HistoryCounts,
  RecalledMemoryItem,
  SyncWorkspacePayload,
  TurnRecordPayload,
} from '../historyTypes/historyTypes.ts';

let memoryConfiguredState: boolean | null = null;

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with HTTP ${res.status}.`);
  }
  return (data ?? {}) as T;
}

export async function fetchHistoryStatus(): Promise<{
  configured: boolean;
  counts: HistoryCounts | null;
  error?: string;
}> {
  const headers = await buildFirebaseAuthHeaders();
  const res = await fetch('/api/history/status', { headers });
  const data = await parseJsonOrThrow<{ configured: boolean; counts: HistoryCounts | null; error?: string }>(res);
  memoryConfiguredState = Boolean(data.configured);
  return data;
}

export async function syncCloudWorkspace(payload: SyncWorkspacePayload): Promise<{
  configured: boolean;
  syncedSessions: number;
  syncedMemories: number;
  sessions: AgentSession[];
}> {
  const headers = { 'Content-Type': 'application/json', ...(await buildFirebaseAuthHeaders()) };
  const res = await fetch('/api/history/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{
    configured: boolean;
    syncedSessions: number;
    syncedMemories: number;
    sessions: AgentSession[];
  }>(res);
  memoryConfiguredState = Boolean(data.configured);
  return data;
}

export async function renameCloudSession(id: string, title: string): Promise<void> {
  const headers = { 'Content-Type': 'application/json', ...(await buildFirebaseAuthHeaders()) };
  const res = await fetch(`/api/history/sessions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ title }),
  });
  await parseJsonOrThrow(res);
}

export async function deleteCloudSession(id: string): Promise<void> {
  const headers = await buildFirebaseAuthHeaders();
  const res = await fetch(`/api/history/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  await parseJsonOrThrow(res);
}

export async function fetchHistoryCategory(
  category: HistoryCategory,
  query: string
): Promise<{ configured: boolean; items: unknown[]; counts: HistoryCounts | null }> {
  const headers = await buildFirebaseAuthHeaders();
  const params = new URLSearchParams({ category, q: query, limit: '50' });
  const res = await fetch(`/api/history?${params.toString()}`, { headers });
  return parseJsonOrThrow(res);
}

export async function recordTurnHistory(payload: TurnRecordPayload): Promise<{ configured: boolean }> {
  const headers = { 'Content-Type': 'application/json', ...(await buildFirebaseAuthHeaders()) };
  const res = await fetch('/api/history/record', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function deleteHistoryItem(category: HistoryCategory, id: string): Promise<void> {
  const headers = await buildFirebaseAuthHeaders();
  const res = await fetch(`/api/history/${encodeURIComponent(category)}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  await parseJsonOrThrow(res);
}

export async function recallPersistentMemory(
  query: string,
  limit = 6
): Promise<{ configured: boolean; items: RecalledMemoryItem[] }> {
  if (memoryConfiguredState === false) {
    return { configured: false, items: [] };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const headers = { 'Content-Type': 'application/json', ...(await buildFirebaseAuthHeaders()) };
    const res = await fetch('/api/memory/recall', {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({ query, limit }),
    });
    if (!res.ok) return { configured: false, items: [] };
    const data = (await res.json()) as { configured: boolean; items: RecalledMemoryItem[] };
    memoryConfiguredState = Boolean(data.configured);
    return data;
  } catch {
    return { configured: false, items: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function clearCloudMemories(): Promise<void> {
  const headers = await buildFirebaseAuthHeaders();
  const res = await fetch('/api/memory', { method: 'DELETE', headers });
  await parseJsonOrThrow(res);
}

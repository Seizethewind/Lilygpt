import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentSession, EpisodicExample } from '../agentTypes/agentTypes.ts';
import {
  clearCloudMemories,
  deleteCloudSession,
  fetchHistoryStatus,
  renameCloudSession,
  syncCloudWorkspace,
} from '../historyApiService/historyApiService.ts';
import type { SupabaseSyncStatus } from '../historyTypes/historyTypes.ts';

function mergeCloudAndLocalSessions(local: AgentSession[], cloud: AgentSession[]): AgentSession[] {
  const byId = new Map<string, AgentSession>();
  for (const s of cloud) byId.set(s.id, s);
  for (const s of local) {
    const existing = byId.get(s.id);
    if (!existing || s.messages.length > existing.messages.length || s.updatedAt > existing.updatedAt) {
      byId.set(s.id, s);
    } else if (s.documents.length > 0 && existing.documents.length === 0) {
      byId.set(s.id, { ...existing, documents: s.documents });
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function useSupabaseSync(params: {
  isAuthorized: boolean;
  userEmail: string | null;
  sessions: AgentSession[];
  episodicExamples: EpisodicExample[];
  setSessions: React.Dispatch<React.SetStateAction<AgentSession[]>>;
}) {
  const [syncStatus, setSyncStatus] = useState<SupabaseSyncStatus>({
    configured: false,
    syncState: 'idle',
    lastSyncedAt: null,
    counts: null,
  });
  const syncedAccountRef = useRef<string | null>(null);
  const latestRef = useRef({ sessions: params.sessions, episodicExamples: params.episodicExamples });
  latestRef.current = { sessions: params.sessions, episodicExamples: params.episodicExamples };

  const refreshStatus = useCallback(async () => {
    if (!params.isAuthorized) return;
    try {
      const status = await fetchHistoryStatus();
      setSyncStatus((prev) => ({
        ...prev,
        configured: status.configured,
        syncState: status.configured ? (prev.syncState === 'syncing' ? 'syncing' : 'synced') : 'unconfigured',
        counts: status.counts,
        error: status.error,
      }));
    } catch (err) {
      setSyncStatus((prev) => ({
        ...prev,
        syncState: 'error',
        error: err instanceof Error ? err.message : 'Status check failed.',
      }));
    }
  }, [params.isAuthorized]);

  const syncNow = useCallback(async () => {
    if (!params.isAuthorized) return;
    setSyncStatus((prev) => ({ ...prev, syncState: 'syncing', error: undefined }));
    try {
      const { sessions, episodicExamples } = latestRef.current;
      const nonEmptySessions = sessions.filter((s) => s.messages.length > 0);
      const res = await syncCloudWorkspace({ sessions: nonEmptySessions, episodicExamples });
      if (!res.configured) {
        setSyncStatus({ configured: false, syncState: 'unconfigured', lastSyncedAt: null, counts: null });
        return;
      }
      if (res.sessions.length > 0) {
        params.setSessions((prev) => mergeCloudAndLocalSessions(prev, res.sessions));
      }
      const status = await fetchHistoryStatus();
      setSyncStatus({
        configured: true,
        syncState: 'synced',
        lastSyncedAt: new Date().toISOString(),
        counts: status.counts,
      });
    } catch (err) {
      setSyncStatus((prev) => ({
        ...prev,
        syncState: 'error',
        error: err instanceof Error ? err.message : 'Supabase sync failed.',
      }));
    }
  }, [params.isAuthorized, params.setSessions]);

  useEffect(() => {
    if (!params.isAuthorized) {
      syncedAccountRef.current = null;
      return;
    }
    const key = params.userEmail ?? 'signed-in';
    if (syncedAccountRef.current === key) return;
    syncedAccountRef.current = key;
    syncNow();
  }, [params.isAuthorized, params.userEmail, syncNow]);

  return {
    syncStatus,
    syncNow,
    refreshStatus,
    renameSessionInCloud: (id: string, title: string) => renameCloudSession(id, title).catch(() => {}),
    deleteSessionInCloud: (id: string) => deleteCloudSession(id).catch(() => {}),
    clearMemoriesInCloud: () => clearCloudMemories().then(() => refreshStatus()).catch(() => {}),
  };
}

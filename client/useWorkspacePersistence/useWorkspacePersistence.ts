import { useEffect, useRef, useState } from 'react';
import type {
  AgentSession,
  CustomTool,
  EpisodicExample,
  RouterStatusInfo,
  StorageVaultStats,
  VerifierStatusInfo,
  VirtualFileEntry,
} from '../agentTypes/agentTypes.ts';
import { createEmptySession } from '../createEmptySession/createEmptySession.ts';
import { fetchRouterStatus } from '../fetchRouterStatus/fetchRouterStatus.ts';
import { fetchVerifierStatus } from '../fetchVerifierStatus/fetchVerifierStatus.ts';
import { runIndexedDbVault } from '../indexedDbVault/indexedDbVault.ts';
import { loadCustomTools } from '../loadCustomTools/loadCustomTools.ts';
import { loadEpisodicMemory } from '../loadEpisodicMemory/loadEpisodicMemory.ts';
import { loadStoredSessions } from '../loadStoredSessions/loadStoredSessions.ts';
import { saveCustomTools } from '../saveCustomTools/saveCustomTools.ts';
import { saveEpisodicMemory } from '../saveEpisodicMemory/saveEpisodicMemory.ts';
import { saveStoredSessions } from '../saveStoredSessions/saveStoredSessions.ts';

export function useWorkspacePersistence(onStorageError: (message: string) => void) {
  const [sessions, setSessions] = useState<AgentSession[]>(() => {
    const stored = loadStoredSessions();
    return stored.length > 0 ? stored : [createEmptySession()];
  });
  const [customTools, setCustomTools] = useState<CustomTool[]>(() => loadCustomTools());
  const [episodicExamples, setEpisodicExamples] = useState<EpisodicExample[]>(() => loadEpisodicMemory());
  const [virtualFiles, setVirtualFiles] = useState<VirtualFileEntry[]>([]);
  const vaultHydratedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestSessionsRef = useRef(sessions);
  latestSessionsRef.current = sessions;
  const lastDocsSigRef = useRef<string>('');
  const [vaultStats, setVaultStats] = useState<StorageVaultStats>({
    usedBytes: 0,
    quotaBytes: 0,
    persisted: false,
    documentCount: 0,
    workspaceFileCount: 0,
  });
  const [verifierStatus, setVerifierStatus] = useState<VerifierStatusInfo>({
    geminiConfigured: false,
    routerConfigured: false,
    routerModel: 'gpt-4o-mini',
  });
  const [routerStatus, setRouterStatus] = useState<RouterStatusInfo>({
    configured: false,
    urlConfigured: false,
    keyCount: 0,
    nextSlot: 1,
    lastUsedSlot: null,
    model: 'gpt-4o-mini',
  });

  useEffect(() => {
    const flushSessions = () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const saved = saveStoredSessions(latestSessionsRef.current);
      if (!saved.ok && saved.error) onStorageError(saved.error);
    };
    window.addEventListener('pagehide', flushSessions);
    return () => {
      window.removeEventListener('pagehide', flushSessions);
      flushSessions();
    };
  }, [onStorageError]);

  useEffect(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      const saved = saveStoredSessions(sessions);
      if (!saved.ok && saved.error) onStorageError(saved.error);
    }, 600);

    if (!vaultHydratedRef.current) return;
    const allDocs = sessions.flatMap((s) => s.documents);
    const docsSig = allDocs.map((d) => `${d.id}:${d.sizeBytes}:${d.addedAt}`).join('|');
    if (docsSig !== lastDocsSigRef.current) {
      lastDocsSigRef.current = docsSig;
      runIndexedDbVault({ mode: 'saveDocs', documents: allDocs }).then((res) => setVaultStats(res.stats));
    }
  }, [sessions, onStorageError]);

  useEffect(() => {
    if (!vaultHydratedRef.current) return;
    runIndexedDbVault({ mode: 'saveWorkspace', files: virtualFiles }).then((res) => setVaultStats(res.stats));
  }, [virtualFiles]);

  useEffect(() => { saveCustomTools(customTools); }, [customTools]);
  useEffect(() => { saveEpisodicMemory(episodicExamples); }, [episodicExamples]);

  useEffect(() => {
    fetchVerifierStatus().then(setVerifierStatus);
    fetchRouterStatus().then(setRouterStatus);
    Promise.all([
      runIndexedDbVault({ mode: 'loadDocs' }),
      runIndexedDbVault({ mode: 'loadWorkspace' }),
    ]).then(([docsRes, wsRes]) => {
      if (docsRes.documents.length > 0) {
        const docMap = new Map(docsRes.documents.map((d) => [d.id, d]));
        setSessions((prev) =>
          prev.map((s) => ({
            ...s,
            documents: s.documents.map((d) => docMap.get(d.id) ?? d),
          }))
        );
      }
      if (wsRes.workspaceFiles.length > 0) setVirtualFiles(wsRes.workspaceFiles);
      setVaultStats(wsRes.stats);
      vaultHydratedRef.current = true;
    });
  }, []);

  const clearFileVault = async () => {
    const cleared = await runIndexedDbVault({ mode: 'clearVault' });
    setSessions((prev) => prev.map((s) => ({ ...s, documents: [] })));
    setVirtualFiles([]);
    setVaultStats(cleared.stats);
  };

  const refreshBackendStatus = async () => {
    const [verifier, router] = await Promise.all([fetchVerifierStatus(), fetchRouterStatus()]);
    setVerifierStatus(verifier);
    setRouterStatus(router);
  };

  return {
    sessions,
    setSessions,
    customTools,
    setCustomTools,
    episodicExamples,
    setEpisodicExamples,
    virtualFiles,
    setVirtualFiles,
    vaultStats,
    verifierStatus,
    routerStatus,
    refreshRouterStatus: () => fetchRouterStatus().then(setRouterStatus),
    refreshBackendStatus,
    clearFileVault,
  };
}

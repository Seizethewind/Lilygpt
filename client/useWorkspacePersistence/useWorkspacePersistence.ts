import { useEffect, useRef, useState } from 'react';
import type {
  AgentSession,
  CustomTool,
  EpisodicExample,
  ModalStatusInfo,
  StorageVaultStats,
  VerifierStatusInfo,
  VirtualFileEntry,
} from '../agentTypes/agentTypes.ts';
import { createEmptySession } from '../createEmptySession/createEmptySession.ts';
import { fetchModalStatus } from '../fetchModalStatus/fetchModalStatus.ts';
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
  const [modalStatus, setModalStatus] = useState<ModalStatusInfo>({
    configured: false,
    urlConfigured: false,
    keyCount: 0,
    nextSlot: 1,
    lastUsedSlot: null,
    model: 'Qwen/Qwen3-0.6B',
  });

  useEffect(() => {
    const saved = saveStoredSessions(sessions);
    if (!saved.ok && saved.error) onStorageError(saved.error);
    if (!vaultHydratedRef.current) return;
    const allDocs = sessions.flatMap((s) => s.documents);
    runIndexedDbVault({ mode: 'saveDocs', documents: allDocs }).then((res) => setVaultStats(res.stats));
  }, [sessions, onStorageError]);

  useEffect(() => {
    if (!vaultHydratedRef.current) return;
    runIndexedDbVault({ mode: 'saveWorkspace', files: virtualFiles }).then((res) => setVaultStats(res.stats));
  }, [virtualFiles]);

  useEffect(() => { saveCustomTools(customTools); }, [customTools]);
  useEffect(() => { saveEpisodicMemory(episodicExamples); }, [episodicExamples]);

  useEffect(() => {
    fetchVerifierStatus().then(setVerifierStatus);
    fetchModalStatus().then(setModalStatus);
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
    const [verifier, modal] = await Promise.all([fetchVerifierStatus(), fetchModalStatus()]);
    setVerifierStatus(verifier);
    setModalStatus(modal);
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
    modalStatus,
    refreshModalStatus: () => fetchModalStatus().then(setModalStatus),
    refreshBackendStatus,
    clearFileVault,
  };
}

import type {
  AttachedDocument,
  StorageVaultStats,
  VirtualFileEntry,
} from '../agentTypes/agentTypes.ts';
import { runOpfsVault } from '../opfsVault/opfsVault.ts';

const DB_NAME = 'lilyai-vault';
const DB_VERSION = 1;
const DOC_STORE = 'documents';
const WORKSPACE_STORE = 'workspaceFiles';

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DOC_STORE)) {
        db.createObjectStore(DOC_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(WORKSPACE_STORE)) {
        db.createObjectStore(WORKSPACE_STORE, { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function readAllStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => resolve([]);
  });
}

export async function runIndexedDbVault(
  op:
    | { mode: 'saveDocs'; documents: AttachedDocument[] }
    | { mode: 'loadDocs' }
    | { mode: 'saveWorkspace'; files: VirtualFileEntry[] }
    | { mode: 'loadWorkspace' }
    | { mode: 'stats' }
    | { mode: 'clearVault' }
): Promise<{
  documents: AttachedDocument[];
  workspaceFiles: VirtualFileEntry[];
  stats: StorageVaultStats;
}> {
  const opfsOp = op.mode === 'stats' ? ({ mode: 'probe' } as const) : op;
  const opfsResult = await runOpfsVault(opfsOp);
  const backend: 'opfs' | 'indexeddb' = opfsResult.supported ? 'opfs' : 'indexeddb';

  const emptyStats: StorageVaultStats = {
    usedBytes: 0,
    quotaBytes: 0,
    persisted: false,
    documentCount: 0,
    workspaceFileCount: 0,
    backend,
  };

  const db = await openVaultDb();
  if (!db) {
    return {
      documents: opfsResult.documents ?? [],
      workspaceFiles: opfsResult.workspaceFiles ?? [],
      stats: emptyStats,
    };
  }

  try {
    if (op.mode === 'saveDocs') {
      await navigator.storage?.persist?.().catch(() => false);
      await new Promise<void>((resolve) => {
        const tx = db.transaction(DOC_STORE, 'readwrite');
        const store = tx.objectStore(DOC_STORE);
        store.clear();
        for (const doc of op.documents) store.put(doc);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } else if (op.mode === 'saveWorkspace') {
      await navigator.storage?.persist?.().catch(() => false);
      await new Promise<void>((resolve) => {
        const tx = db.transaction(WORKSPACE_STORE, 'readwrite');
        const store = tx.objectStore(WORKSPACE_STORE);
        store.clear();
        for (const file of op.files) store.put(file);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } else if (op.mode === 'clearVault') {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([DOC_STORE, WORKSPACE_STORE], 'readwrite');
        tx.objectStore(DOC_STORE).clear();
        tx.objectStore(WORKSPACE_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }

    const idbDocs = await readAllStore<AttachedDocument>(db, DOC_STORE);
    const idbFiles = await readAllStore<VirtualFileEntry>(db, WORKSPACE_STORE);
    const documents = opfsResult.documents ?? idbDocs;
    const workspaceFiles = opfsResult.workspaceFiles ?? idbFiles;
    const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
    const persisted = await navigator.storage?.persisted?.().catch(() => false);

    return {
      documents: op.mode === 'loadDocs' ? documents : [],
      workspaceFiles: op.mode === 'loadWorkspace' ? workspaceFiles : [],
      stats: {
        usedBytes: estimate?.usage ?? 0,
        quotaBytes: estimate?.quota ?? 0,
        persisted: Boolean(persisted),
        documentCount: documents.length,
        workspaceFileCount: workspaceFiles.length,
        backend,
      },
    };
  } finally {
    db.close();
  }
}

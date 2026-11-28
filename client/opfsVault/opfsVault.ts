import type { AttachedDocument, VirtualFileEntry } from '../agentTypes/agentTypes.ts';

const OPFS_DIR = 'lilyai-vault';
const DOCS_FILE = 'documents.json';
const WORKSPACE_FILE = 'workspace-files.json';

async function openOpfsDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR, { create: true });
  } catch {
    return null;
  }
}

async function readOpfsJson<T>(dir: FileSystemDirectoryHandle, fileName: string): Promise<T[] | null> {
  try {
    const handle = await dir.getFileHandle(fileName);
    const file = await handle.getFile();
    const raw = await file.text();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return null;
  }
}

async function writeOpfsJson<T>(dir: FileSystemDirectoryHandle, fileName: string, data: T[]): Promise<boolean> {
  try {
    const handle = await dir.getFileHandle(fileName, { create: true });
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(data));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function runOpfsVault(
  op:
    | { mode: 'saveDocs'; documents: AttachedDocument[] }
    | { mode: 'loadDocs' }
    | { mode: 'saveWorkspace'; files: VirtualFileEntry[] }
    | { mode: 'loadWorkspace' }
    | { mode: 'clearVault' }
    | { mode: 'probe' }
): Promise<{
  supported: boolean;
  documents: AttachedDocument[] | null;
  workspaceFiles: VirtualFileEntry[] | null;
}> {
  const dir = await openOpfsDir();
  if (!dir) return { supported: false, documents: null, workspaceFiles: null };

  if (op.mode === 'saveDocs') {
    await writeOpfsJson(dir, DOCS_FILE, op.documents);
  } else if (op.mode === 'saveWorkspace') {
    await writeOpfsJson(dir, WORKSPACE_FILE, op.files);
  } else if (op.mode === 'clearVault') {
    await writeOpfsJson(dir, DOCS_FILE, []);
    await writeOpfsJson(dir, WORKSPACE_FILE, []);
  }

  const documents =
    op.mode === 'loadDocs' ? await readOpfsJson<AttachedDocument>(dir, DOCS_FILE) : null;
  const workspaceFiles =
    op.mode === 'loadWorkspace' ? await readOpfsJson<VirtualFileEntry>(dir, WORKSPACE_FILE) : null;

  return { supported: true, documents, workspaceFiles };
}

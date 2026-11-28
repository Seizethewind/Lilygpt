import type { WorkspaceBackupBundle } from '../agentTypes/agentTypes.ts';

export async function parseWorkspaceBackupFile(file: File): Promise<WorkspaceBackupBundle> {
  const raw = await file.text();
  return validateWorkspaceBundle(JSON.parse(raw));
}

export function validateWorkspaceBundle(parsed: unknown): WorkspaceBackupBundle {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  const obj = parsed as Partial<WorkspaceBackupBundle>;
  if (!Array.isArray(obj.sessions)) {
    throw new Error('Backup file is missing sessions.');
  }
  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    sessions: obj.sessions,
    customTools: Array.isArray(obj.customTools) ? obj.customTools : [],
    episodicExamples: Array.isArray(obj.episodicExamples) ? obj.episodicExamples : [],
    virtualFiles: Array.isArray(obj.virtualFiles) ? obj.virtualFiles : [],
  };
}

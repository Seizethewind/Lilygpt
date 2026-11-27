import type { WebContainer } from '@webcontainer/api';
import type { VirtualFileEntry } from '../agentTypes/agentTypes.ts';

export async function syncVirtualWorkspaceFiles(
  instance: WebContainer
): Promise<VirtualFileEntry[]> {
  try {
    await instance.fs.mkdir('/workspace', { recursive: true });
    const entries = await instance.fs.readdir('/workspace', { withFileTypes: true });
    const files: VirtualFileEntry[] = [];

    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }
      const fullPath = `/workspace/${entry.name}`;
      const content = await instance.fs.readFile(fullPath, 'utf-8').catch(() => '');
      files.push({
        path: fullPath,
        content: content.slice(0, 20000),
        sizeBytes: new Blob([content]).size,
        updatedAt: new Date().toISOString(),
      });
    }

    return files;
  } catch {
    return [];
  }
}

import type { CustomTool } from '../agentTypes/agentTypes.ts';

export function saveCustomTools(tools: CustomTool[]): void {
  try {
    window.localStorage.setItem('lilyai.customTools.v1', JSON.stringify(tools));
  } catch {
    // Ignore storage quota errors cleanly on secondary registries
  }
}

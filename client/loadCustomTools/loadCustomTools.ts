import type { CustomTool } from '../agentTypes/agentTypes.ts';

export function loadCustomTools(): CustomTool[] {
  try {
    const raw = window.localStorage.getItem('lilyai.customTools.v1');
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is CustomTool =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.code === 'string'
    );
  } catch {
    return [];
  }
}

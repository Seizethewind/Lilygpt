import type { AgentSession } from '../agentTypes/agentTypes.ts';

export function loadStoredSessions(): AgentSession[] {
  try {
    const raw = window.localStorage.getItem('lilyai.sessions.v1');
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is AgentSession =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        Array.isArray(item.messages) &&
        Array.isArray(item.documents)
    );
  } catch {
    return [];
  }
}

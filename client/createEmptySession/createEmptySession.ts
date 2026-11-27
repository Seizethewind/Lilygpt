import type { AgentSession } from '../agentTypes/agentTypes.ts';

export function createEmptySession(): AgentSession {
  const now = new Date().toISOString();
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return {
    id: `session-${Date.now()}-${randomSuffix}`,
    title: 'Untitled session',
    createdAt: now,
    updatedAt: now,
    messages: [],
    documents: [],
  };
}

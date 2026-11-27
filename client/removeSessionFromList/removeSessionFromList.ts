import type { AgentSession } from '../agentTypes/agentTypes.ts';
import { createEmptySession } from '../createEmptySession/createEmptySession.ts';

export function removeSessionFromList(
  sessions: AgentSession[],
  targetId: string,
  activeId: string
): { nextSessions: AgentSession[]; nextActiveId: string } {
  const remaining = sessions.filter((s) => s.id !== targetId);
  if (remaining.length === 0) {
    const fresh = createEmptySession();
    return { nextSessions: [fresh], nextActiveId: fresh.id };
  }
  const nextActiveId = targetId === activeId ? remaining[0].id : activeId;
  return { nextSessions: remaining, nextActiveId };
}

import type { AgentSession } from '../agentTypes/agentTypes.ts';

export function sliceSessionForEdit(
  session: AgentSession,
  messageId: string
): { nextSession: AgentSession; restoredText: string | null } {
  const idx = session.messages.findIndex((m) => m.id === messageId);
  if (idx === -1) return { nextSession: session, restoredText: null };
  const target = session.messages[idx];
  return {
    nextSession: {
      ...session,
      updatedAt: new Date().toISOString(),
      messages: session.messages.slice(0, idx),
    },
    restoredText: target.content,
  };
}

export function sliceSessionForRegenerate(
  session: AgentSession,
  assistantMessageId: string
): { nextSession: AgentSession; promptToRun: string | null } {
  const idx = session.messages.findIndex((m) => m.id === assistantMessageId);
  if (idx === -1) return { nextSession: session, promptToRun: null };
  const precedingUser = [...session.messages.slice(0, idx)]
    .reverse()
    .find((m) => m.role === 'user');
  if (!precedingUser?.content.trim()) {
    return { nextSession: session, promptToRun: null };
  }
  const cutIdx = session.messages.findIndex((m) => m.id === precedingUser.id);
  return {
    nextSession: {
      ...session,
      updatedAt: new Date().toISOString(),
      messages: session.messages.slice(0, cutIdx),
    },
    promptToRun: precedingUser.content,
  };
}

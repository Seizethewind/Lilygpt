import type { AgentSession } from '../agentTypes/agentTypes.ts';

export function saveStoredSessions(sessions: AgentSession[]): { ok: boolean; error?: string } {
  try {
    const lightweight = sessions.map((session) => ({
      ...session,
      documents: session.documents.map((doc) => ({
        ...doc,
        base64Data: undefined,
        textContent: doc.textContent ? doc.textContent.slice(0, 60000) : undefined,
      })),
    }));
    window.localStorage.setItem('lilyai.sessions.v1', JSON.stringify(lightweight));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Browser storage quota exceeded. Remove older sessions or large documents.',
    };
  }
}

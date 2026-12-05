import type { IncomingSyncSession } from '../historyTypes/historyTypes.ts';
import { supabaseRest } from '../supabaseClient/supabaseClient.ts';

interface StoredSessionRow {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface StoredMessageRow {
  id: string;
  session_id: string;
  role: 'user' | 'assistant';
  content: string;
  local_draft: string | null;
  routed_via: string | null;
  routing_reason: string | null;
  trace_steps: unknown[];
  sources: Array<{ title: string; url: string }>;
  verification_verdict: string | null;
  attempts_used: number | null;
  created_at: string;
}

export async function upsertSessionsBatch(userId: string, sessions: IncomingSyncSession[]): Promise<number> {
  const valid = sessions.filter((s) => s && typeof s.id === 'string' && s.id.trim().length > 0).slice(0, 60);
  if (valid.length === 0) return 0;

  const sessionRows = valid.map((s) => {
    const lastRouted = [...(s.messages ?? [])].reverse().find((m) => m.routedVia)?.routedVia ?? null;
    const msgCount =
      typeof s.totalMessageCount === 'number'
        ? Math.max(s.totalMessageCount, Array.isArray(s.messages) ? s.messages.length : 0)
        : Array.isArray(s.messages)
          ? s.messages.length
          : 0;
    return {
      id: s.id,
      user_id: userId,
      title: (s.title || 'New session').slice(0, 140),
      message_count: msgCount,
      last_routed_via: lastRouted,
      created_at: s.createdAt || new Date().toISOString(),
      updated_at: s.updatedAt || new Date().toISOString(),
    };
  });

  await supabaseRest({
    pathAndQuery: 'sessions?on_conflict=id',
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: sessionRows,
  });

  const messageRows = valid.flatMap((s) =>
    (s.messages ?? []).slice(-120).map((m) => ({
      id: m.id,
      session_id: s.id,
      user_id: userId,
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: (m.content ?? '').slice(0, 24000),
      local_draft: m.localDraft ? m.localDraft.slice(0, 12000) : null,
      routed_via: m.routedVia ?? null,
      routing_reason: m.routingReason ?? null,
      trace_steps: Array.isArray(m.traceSteps)
        ? m.traceSteps.slice(-24).map((step) => {
            if (step && typeof step === 'object') {
              const { rawOutput: _raw, ...rest } = step as Record<string, unknown>;
              return rest;
            }
            return step;
          })
        : [],
      sources: Array.isArray(m.sources) ? m.sources.slice(0, 30) : [],
      verification_verdict: m.verificationReport?.verdict ?? null,
      attempts_used: m.verificationReport?.attemptsUsed ?? null,
      created_at: m.createdAt || new Date().toISOString(),
    }))
  );

  if (messageRows.length > 0) {
    await supabaseRest({
      pathAndQuery: 'messages?on_conflict=id',
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: messageRows,
    });
  }

  return sessionRows.length;
}

export async function fetchUserCloudSessions(userId: string, limit = 40): Promise<IncomingSyncSession[]> {
  const safeLimit = Math.min(80, Math.max(1, limit));
  const sessions = await supabaseRest<StoredSessionRow[]>({
    pathAndQuery: `sessions?user_id=eq.${encodeURIComponent(userId)}&order=updated_at.desc&limit=${safeLimit}`,
  });

  if (!Array.isArray(sessions) || sessions.length === 0) return [];

  const sessionIds = sessions.map((s) => `"${s.id.replace(/"/g, '')}"`).join(',');
  const messages = await supabaseRest<StoredMessageRow[]>({
    pathAndQuery: `messages?user_id=eq.${encodeURIComponent(userId)}&session_id=in.(${encodeURIComponent(sessionIds)})&order=created_at.asc`,
  });

  const grouped = new Map<string, IncomingSyncSession['messages']>();
  for (const row of messages ?? []) {
    const list = grouped.get(row.session_id) ?? [];
    list.push({
      id: row.id,
      role: row.role,
      content: row.content,
      ...(row.local_draft ? { localDraft: row.local_draft } : {}),
      ...(row.routed_via ? { routedVia: row.routed_via } : {}),
      ...(row.routing_reason ? { routingReason: row.routing_reason } : {}),
      traceSteps: Array.isArray(row.trace_steps) ? row.trace_steps : [],
      sources: Array.isArray(row.sources) ? row.sources : [],
      createdAt: row.created_at,
    });
    grouped.set(row.session_id, list);
  }

  return sessions.map((s) => ({
    id: s.id,
    title: s.title,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
    messages: grouped.get(s.id) ?? [],
  }));
}

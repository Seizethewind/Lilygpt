import { generateGeminiEmbedding } from '../generateGeminiEmbedding/generateGeminiEmbedding.ts';
import type { RecalledMatchRow } from '../historyTypes/historyTypes.ts';
import { normalizeUrlEntry } from '../normalizeUrlEntry/normalizeUrlEntry.ts';
import { sanitizeLogText } from '../sanitizeWorkspaceLog/sanitizeWorkspaceLog.ts';
import type { ServerGroundingSource, ServerTraceEvent } from '../serverTypes/serverTypes.ts';
import { getSupabaseConfig, supabaseRest, supabaseRpc } from '../supabaseClient/supabaseClient.ts';
import { upsertSessionsBatch } from '../syncSessionsToSupabase/syncSessionsToSupabase.ts';
import { loadTelegramTurns } from './telegramStore.ts';

export async function recallTelegramMemoryContext(uid: string, query: string): Promise<string> {
  if (!getSupabaseConfig().configured || !query.trim()) return '';
  try {
    const cleanQuery = sanitizeLogText(query, 320);
    const embedding = await generateGeminiEmbedding(cleanQuery, uid);
    const rows = await supabaseRpc<RecalledMatchRow[]>('match_lily_memories_and_research', {
      p_user_id: uid,
      p_query: cleanQuery,
      p_embedding: embedding ? `[${embedding.join(',')}]` : null,
      p_limit: 4,
    });
    if (!Array.isArray(rows) || rows.length === 0) return '';
    return rows.map((r) => `- [${r.source_kind}] ${r.prompt}: ${r.lesson || r.content}`).join('\n');
  } catch {
    return '';
  }
}

export async function syncTelegramTurnToCloud(params: {
  uid: string;
  chatId: string;
  botUsername: string;
  userText: string;
  assistantText: string;
  routedVia: 'router' | 'gemini' | 'command';
  traces: ServerTraceEvent[];
  sources: ServerGroundingSource[];
  durationMs: number;
  outcome?: 'succeeded' | 'failed';
  errorDetail?: string;
}): Promise<void> {
  if (!getSupabaseConfig().configured) return;
  try {
    const sessionId = `tg-${params.chatId}`;
    const now = new Date().toISOString();
    const turns = await loadTelegramTurns(params.chatId);
    const title = `Telegram · @${(params.botUsername || 'LilyAi').replace(/^@/, '')}`;
    const sessionMessages = turns.map((t, idx) => ({
      id: `${sessionId}-${idx}-${t.createdAt}`,
      role: t.role,
      content: t.content,
      routedVia: t.role === 'assistant' ? params.routedVia : undefined,
      routingReason: t.role === 'assistant' ? 'Telegram Bot' : undefined,
      traceSteps: t.role === 'assistant' && idx === turns.length - 1 ? params.traces : [],
      sources: t.role === 'assistant' && idx === turns.length - 1 ? params.sources : [],
      createdAt: t.createdAt,
    }));

    await upsertSessionsBatch(params.uid, [
      {
        id: sessionId,
        title,
        createdAt: sessionMessages[0]?.createdAt ?? now,
        updatedAt: now,
        messages: sessionMessages,
        totalMessageCount: sessionMessages.length,
      },
    ]);

    const runId = `tg-run-${Date.now()}`;
    const toolNames = Array.from(
      new Set(
        params.traces
          .filter((t) => t.type === 'tool_result' || t.type === 'tool_call')
          .map((t) => t.label.replace(/^(Result|Tool)\s*·\s*/i, '').trim())
      )
    ).slice(0, 12);

    await supabaseRest({
      pathAndQuery: 'task_runs?on_conflict=id',
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: runId,
        user_id: params.uid,
        session_id: sessionId,
        message_id: sessionMessages[sessionMessages.length - 1]?.id ?? null,
        prompt_summary: sanitizeLogText(params.userText, 320),
        outcome: params.outcome ?? 'succeeded',
        verification_verdict: 'skipped',
        attempts_used: 1,
        max_attempts: 1,
        provider: params.routedVia,
        model_used: params.routedVia,
        tool_names: toolNames,
        issues: [],
        error_detail: params.errorDetail ? sanitizeLogText(params.errorDetail, 420) : null,
        lesson: null,
        duration_ms: Math.max(0, Math.round(params.durationMs)),
      },
    });

    if (params.sources.length > 0 && params.assistantText.trim()) {
      const query = sanitizeLogText(params.userText, 320);
      const summary = sanitizeLogText(params.assistantText, 1200);
      const embedding = await generateGeminiEmbedding(`${query}\n${summary}`, params.uid);
      await supabaseRest({
        pathAndQuery: 'research_entries?on_conflict=id',
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          id: `tg-res-${Date.now()}`,
          user_id: params.uid,
          session_id: sessionId,
          query,
          summary,
          provider: params.routedVia,
          sources: params.sources.slice(0, 15),
          ...(embedding ? { embedding } : {}),
        },
      });
    }

    await Promise.all(
      params.sources.slice(0, 12).map((src) => {
        const norm = normalizeUrlEntry(src.url);
        if (!norm) return Promise.resolve();
        return supabaseRpc('upsert_url_history', {
          p_id: `tg-url-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          p_user_id: params.uid,
          p_normalized_url: norm.normalizedUrl,
          p_display_url: norm.displayUrl,
          p_title: sanitizeLogText(src.title || norm.domain, 160),
          p_domain: norm.domain,
          p_source_type: 'web_search',
        }).catch(() => {});
      })
    );
  } catch {
    // Cloud history sync is best-effort so Telegram replies never fail on DB errors.
  }
}

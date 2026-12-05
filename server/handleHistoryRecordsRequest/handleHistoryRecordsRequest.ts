import type { Request, Response } from 'express';
import { generateGeminiEmbedding } from '../generateGeminiEmbedding/generateGeminiEmbedding.ts';
import type {
  HistoryCategory,
  IncomingSyncSession,
  TaskOutcome,
  TaskVerificationVerdict,
} from '../historyTypes/historyTypes.ts';
import { normalizeUrlEntry } from '../normalizeUrlEntry/normalizeUrlEntry.ts';
import { fetchHistoryCategoryCounts, queryHistoryCategory } from '../querySupabaseHistory/querySupabaseHistory.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { extractKeywords, sanitizeLogText } from '../sanitizeWorkspaceLog/sanitizeWorkspaceLog.ts';
import { getSupabaseConfig, supabaseRest, supabaseRpc } from '../supabaseClient/supabaseClient.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';
import { upsertSessionsBatch } from '../syncSessionsToSupabase/syncSessionsToSupabase.ts';

interface RecordTurnBody {
  session?: IncomingSyncSession;
  taskRun?: {
    id?: string;
    sessionId?: string;
    messageId?: string;
    promptSummary: string;
    outcome: TaskOutcome;
    verificationVerdict: TaskVerificationVerdict;
    attemptsUsed?: number;
    maxAttempts?: number;
    provider?: string;
    modelUsed?: string;
    toolNames?: string[];
    issues?: string[];
    errorDetail?: string;
    lesson?: string;
    durationMs?: number;
  };
  research?: {
    id?: string;
    sessionId?: string;
    query: string;
    summary: string;
    provider?: string;
    sources?: Array<{ title: string; url: string }>;
  };
  urls?: Array<{ url: string; title?: string; sourceType?: 'web_search' | 'user_prompt' | 'tool_fetch' }>;
}

async function persistTurnRecord(userId: string, body: RecordTurnBody): Promise<void> {
  const tasks: Array<Promise<unknown>> = [];
  const sessionTask = body.session ? upsertSessionsBatch(userId, [body.session]) : Promise.resolve(0);
  tasks.push(sessionTask);

  if (body.taskRun?.promptSummary) {
    const run = body.taskRun;
    const runId = run.id || `run-${Date.now()}`;
    const promptSummary = sanitizeLogText(run.promptSummary, 320);
    const errorDetail = run.errorDetail ? sanitizeLogText(run.errorDetail, 420) : null;
    const lesson = run.lesson ? sanitizeLogText(run.lesson, 380) : null;

    tasks.push((async () => {
      await sessionTask;
      const memText = [promptSummary, lesson ?? errorDetail ?? ''].filter(Boolean).join('\n');
      const embeddingPromise = lesson || errorDetail ? generateGeminiEmbedding(memText, userId) : Promise.resolve(null);
      const [embedding] = await Promise.all([
        embeddingPromise,
        supabaseRest({
          pathAndQuery: 'task_runs?on_conflict=id',
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: {
            id: runId, user_id: userId, session_id: run.sessionId ?? null, message_id: run.messageId ?? null,
            prompt_summary: promptSummary, outcome: run.outcome === 'failed' ? 'failed' : 'succeeded',
            verification_verdict: run.verificationVerdict ?? 'skipped',
            attempts_used: Math.max(1, run.attemptsUsed ?? 1), max_attempts: Math.max(1, run.maxAttempts ?? 1),
            provider: run.provider || 'local', model_used: run.modelUsed ?? null,
            tool_names: Array.isArray(run.toolNames) ? run.toolNames.slice(0, 12) : [],
            issues: Array.isArray(run.issues) ? run.issues.map((i) => sanitizeLogText(i, 220)).slice(0, 8) : [],
            error_detail: errorDetail, lesson, duration_ms: Math.max(0, Math.round(run.durationMs ?? 0)),
          },
        }),
      ]);

      if (lesson || errorDetail) {
        const memType = run.outcome === 'failed' || run.verificationVerdict === 'error' ? 'error_avoidance' : 'verified_lesson';
        await supabaseRest({
          pathAndQuery: 'memories?on_conflict=id',
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: {
            id: `mem-${runId}`, user_id: userId, source_run_id: runId, memory_type: memType,
            prompt: promptSummary, content: lesson ?? errorDetail ?? promptSummary, lesson,
            tool_name: run.toolNames?.[0] ?? null, keywords: extractKeywords(memText),
            was_correction: run.verificationVerdict === 'corrected' || run.outcome === 'failed',
            ...(embedding ? { embedding } : {}),
          },
        });
      }
    })());
  }

  if (body.research?.query && body.research?.summary) {
    const resId = body.research.id || `res-${Date.now()}`;
    const query = sanitizeLogText(body.research.query, 320);
    const summary = sanitizeLogText(body.research.summary, 1400);
    const researchSessionId = body.research.sessionId ?? null;
    const researchProvider = body.research.provider || 'gemini';
    const researchSources = Array.isArray(body.research.sources) ? body.research.sources.slice(0, 20) : [];

    tasks.push((async () => {
      const [embedding] = await Promise.all([generateGeminiEmbedding(`${query}\n${summary}`, userId), sessionTask]);
      await supabaseRest({
        pathAndQuery: 'research_entries?on_conflict=id',
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          id: resId, user_id: userId, session_id: researchSessionId,
          query, summary, provider: researchProvider, sources: researchSources,
          ...(embedding ? { embedding } : {}),
        },
      });
    })());
  }

  const urlOps = (body.urls ?? []).slice(0, 20).map((item) => {
    const normalized = normalizeUrlEntry(item.url);
    if (!normalized) return null;
    return supabaseRpc('upsert_url_history', {
      p_id: `url-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      p_user_id: userId, p_normalized_url: normalized.normalizedUrl, p_display_url: normalized.displayUrl,
      p_title: sanitizeLogText(item.title || normalized.domain, 160), p_domain: normalized.domain,
      p_source_type: item.sourceType ?? 'web_search',
    });
  }).filter((op): op is Promise<unknown> => Boolean(op));
  tasks.push(...urlOps);

  await Promise.all(tasks);
}

export async function handleHistoryRecordsRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const configured = getSupabaseConfig().configured;
  if (req.path.endsWith('/status') || (req.method === 'GET' && req.query?.statusOnly === '1')) {
    if (!configured) { res.json({ configured: false, counts: null }); return; }
    try {
      res.json({ configured: true, counts: await fetchHistoryCategoryCounts(user.uid) });
    } catch (err) {
      res.json({ configured: true, counts: null, error: err instanceof Error ? err.message : 'Status check failed.' });
    }
    return;
  }

  if (!configured) {
    res.json(req.method === 'GET' ? { configured: false, items: [], counts: null } : { configured: false, ok: false });
    return;
  }

  try {
    if (req.method === 'GET') {
      const category = String(req.query?.category ?? 'chats') as HistoryCategory;
      const [items, counts] = await Promise.all([
        queryHistoryCategory(user.uid, category, String(req.query?.q ?? ''), Number(req.query?.limit ?? 50)),
        fetchHistoryCategoryCounts(user.uid),
      ]);
      res.json({ configured: true, items, counts });
      return;
    }

    if (req.method === 'POST') {
      await syncProviderPools(user.uid);
      await persistTurnRecord(user.uid, (req.body ?? {}) as RecordTurnBody);
      res.json({ configured: true, ok: true });
      return;
    }

    if (req.method === 'DELETE') {
      const category = String(req.params?.category ?? '');
      const id = String(req.params?.id ?? '').trim();
      if (!id) { res.status(400).json({ error: 'Record ID is required.' }); return; }
      const table = category === 'chats' ? 'sessions' : category === 'research' ? 'research_entries' : category === 'urls' ? 'url_history' : 'task_runs';
      await supabaseRest({
        pathAndQuery: `${table}?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(user.uid)}`,
        method: 'DELETE', prefer: 'return=minimal',
      });
      res.json({ ok: true });
      return;
    }
    res.status(405).json({ error: 'Unsupported history method.' });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'History request failed.' });
  }
}

import type { Request, Response } from 'express';
import { generateGeminiEmbedding } from '../generateGeminiEmbedding/generateGeminiEmbedding.ts';
import type { IncomingSyncEpisodic, IncomingSyncSession } from '../historyTypes/historyTypes.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { extractKeywords, sanitizeLogText } from '../sanitizeWorkspaceLog/sanitizeWorkspaceLog.ts';
import { getSupabaseConfig, supabaseRest } from '../supabaseClient/supabaseClient.ts';
import { fetchUserCloudSessions, upsertSessionsBatch } from '../syncSessionsToSupabase/syncSessionsToSupabase.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

async function syncEpisodicBatch(userId: string, examples: IncomingSyncEpisodic[]): Promise<number> {
  const valid = examples.filter((e) => e && typeof e.id === 'string' && typeof e.prompt === 'string').slice(0, 60);
  if (valid.length === 0) return 0;

  const rows = await Promise.all(
    valid.map(async (ex) => {
      const prompt = sanitizeLogText(ex.prompt, 400);
      const lesson = ex.lesson ? sanitizeLogText(ex.lesson, 360) : null;
      const content = sanitizeLogText(ex.verifiedAnswer, 500);
      const embedText = [prompt, lesson ?? '', content].filter(Boolean).join('\n');
      const embedding = await generateGeminiEmbedding(embedText, userId);
      const memoryType = ex.wasCorrection ? 'error_avoidance' : 'verified_lesson';

      return {
        id: ex.id,
        user_id: userId,
        memory_type: memoryType,
        prompt,
        content,
        lesson,
        tool_name: ex.toolName ?? null,
        keywords: ex.keywords?.length ? ex.keywords.slice(0, 12) : extractKeywords(embedText),
        was_correction: Boolean(ex.wasCorrection),
        ...(embedding ? { embedding } : {}),
        created_at: ex.createdAt || new Date().toISOString(),
      };
    })
  );

  await supabaseRest({
    pathAndQuery: 'memories?on_conflict=id',
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: rows,
  });

  return rows.length;
}

export async function handleHistorySyncRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  if (!getSupabaseConfig().configured) {
    res.json({ configured: false, syncedSessions: 0, syncedMemories: 0, sessions: [] });
    return;
  }

  try {
    const method = req.method.toUpperCase();
    const sessionId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';

    if (method === 'GET') {
      const sessions = await fetchUserCloudSessions(user.uid);
      res.json({ configured: true, sessions });
      return;
    }

    if (method === 'PATCH' && sessionId) {
      const title = typeof (req.body as { title?: unknown })?.title === 'string'
        ? (req.body as { title: string }).title.trim().slice(0, 140)
        : '';
      if (!title) {
        res.status(400).json({ error: 'Session title is required.' });
        return;
      }
      await supabaseRest({
        pathAndQuery: `sessions?id=eq.${encodeURIComponent(sessionId)}&user_id=eq.${encodeURIComponent(user.uid)}`,
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { title, updated_at: new Date().toISOString() },
      });
      res.json({ ok: true });
      return;
    }

    if (method === 'DELETE' && sessionId) {
      await supabaseRest({
        pathAndQuery: `sessions?id=eq.${encodeURIComponent(sessionId)}&user_id=eq.${encodeURIComponent(user.uid)}`,
        method: 'DELETE',
        prefer: 'return=minimal',
      });
      res.json({ ok: true });
      return;
    }

    if (method === 'POST') {
      await syncProviderPools(user.uid);
      const body = (req.body ?? {}) as {
        sessions?: IncomingSyncSession[];
        episodicExamples?: IncomingSyncEpisodic[];
      };
      const [syncedSessions, syncedMemories] = await Promise.all([
        upsertSessionsBatch(user.uid, Array.isArray(body.sessions) ? body.sessions : []),
        syncEpisodicBatch(user.uid, Array.isArray(body.episodicExamples) ? body.episodicExamples : []),
      ]);
      const sessions = await fetchUserCloudSessions(user.uid);
      res.json({ configured: true, syncedSessions, syncedMemories, sessions });
      return;
    }

    res.status(405).json({ error: 'Unsupported sync method.' });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Supabase sync failed.' });
  }
}

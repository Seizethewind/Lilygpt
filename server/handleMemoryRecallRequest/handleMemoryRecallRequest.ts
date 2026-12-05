import type { Request, Response } from 'express';
import { generateGeminiEmbedding } from '../generateGeminiEmbedding/generateGeminiEmbedding.ts';
import type { MemoryKind, RecalledMatchRow } from '../historyTypes/historyTypes.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { extractKeywords, sanitizeLogText } from '../sanitizeWorkspaceLog/sanitizeWorkspaceLog.ts';
import { getSupabaseConfig, supabaseRest, supabaseRpc } from '../supabaseClient/supabaseClient.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

export async function handleMemoryRecallRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  if (!getSupabaseConfig().configured) {
    res.json({ configured: false, items: [] });
    return;
  }

  try {
    const method = req.method.toUpperCase();
    if (method === 'POST') await syncProviderPools(user.uid);

    if (method === 'DELETE') {
      await supabaseRest({
        pathAndQuery: `memories?user_id=eq.${encodeURIComponent(user.uid)}`,
        method: 'DELETE',
        prefer: 'return=minimal',
      });
      res.json({ ok: true });
      return;
    }

    if (req.path.endsWith('/store') && method === 'POST') {
      const body = (req.body ?? {}) as {
        id?: string;
        memoryType?: MemoryKind;
        prompt: string;
        content: string;
        lesson?: string;
        toolName?: string;
        wasCorrection?: boolean;
      };
      const prompt = sanitizeLogText(body.prompt, 400);
      const content = sanitizeLogText(body.content, 500);
      if (!prompt || !content) {
        res.status(400).json({ error: 'Memory prompt and content are required.' });
        return;
      }
      const lesson = body.lesson ? sanitizeLogText(body.lesson, 360) : null;
      const embedding = await generateGeminiEmbedding([prompt, lesson ?? '', content].filter(Boolean).join('\n'), user.uid);
      await supabaseRest({
        pathAndQuery: 'memories?on_conflict=id',
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          id: body.id || `mem-${Date.now()}`,
          user_id: user.uid,
          memory_type: body.memoryType ?? 'verified_lesson',
          prompt,
          content,
          lesson,
          tool_name: body.toolName ?? null,
          keywords: extractKeywords(`${prompt} ${lesson ?? ''} ${content}`),
          was_correction: Boolean(body.wasCorrection),
          ...(embedding ? { embedding } : {}),
        },
      });
      res.json({ ok: true });
      return;
    }

    if (method === 'POST') {
      const body = (req.body ?? {}) as { query?: string; limit?: number };
      const query = sanitizeLogText(body.query, 500);
      const limit = Math.min(10, Math.max(1, Number(body.limit ?? 6)));
      const embedding = query ? await generateGeminiEmbedding(query, user.uid) : null;

      const rows = await supabaseRpc<RecalledMatchRow[]>('match_lily_memories_and_research', {
        p_user_id: user.uid,
        p_query: query,
        p_embedding: embedding ? `[${embedding.join(',')}]` : null,
        p_limit: limit,
      });

      const items = Array.isArray(rows) ? rows : [];
      const memoryIds = items.filter((i) => i.source_kind === 'memory').map((i) => i.id);
      if (memoryIds.length > 0) {
        supabaseRpc('bump_memory_hits', { p_user_id: user.uid, p_ids: memoryIds }).catch(() => {});
      }

      res.json({ configured: true, items });
      return;
    }

    res.status(405).json({ error: 'Unsupported memory method.' });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Memory operation failed.' });
  }
}

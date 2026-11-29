import type { HistoryCategory } from '../historyTypes/historyTypes.ts';
import { supabaseRest } from '../supabaseClient/supabaseClient.ts';

export interface HistoryCountsSummary {
  chats: number;
  successful: number;
  errors: number;
  verified: number;
  research: number;
  urls: number;
  memories: number;
}

export async function queryHistoryCategory(
  userId: string,
  category: HistoryCategory,
  q: string,
  limit: number
): Promise<unknown[]> {
  const uid = encodeURIComponent(userId);
  const safeLimit = Math.min(80, Math.max(1, limit));
  const cleanQ = q.trim().replace(/[,()*]/g, ' ');
  const like = encodeURIComponent(`*${cleanQ}*`);

  if (category === 'chats') {
    const filter = cleanQ ? `&title=ilike.${like}` : '';
    return (await supabaseRest<unknown[]>({ pathAndQuery: `sessions?user_id=eq.${uid}${filter}&order=updated_at.desc&limit=${safeLimit}` })) ?? [];
  }
  if (category === 'successful') {
    const filter = cleanQ ? `&or=(prompt_summary.ilike.${like},lesson.ilike.${like})` : '';
    return (await supabaseRest<unknown[]>({ pathAndQuery: `task_runs?user_id=eq.${uid}&outcome=eq.succeeded${filter}&order=created_at.desc&limit=${safeLimit}` })) ?? [];
  }
  if (category === 'errors') {
    const filter = cleanQ ? `&or=(prompt_summary.ilike.${like},error_detail.ilike.${like},lesson.ilike.${like})` : '';
    return (await supabaseRest<unknown[]>({ pathAndQuery: `task_runs?user_id=eq.${uid}&or=(outcome.eq.failed,verification_verdict.eq.error)${filter}&order=created_at.desc&limit=${safeLimit}` })) ?? [];
  }
  if (category === 'verified') {
    const filter = cleanQ ? `&or=(prompt_summary.ilike.${like},lesson.ilike.${like})` : '';
    return (await supabaseRest<unknown[]>({ pathAndQuery: `task_runs?user_id=eq.${uid}&verification_verdict=in.(verified,corrected)${filter}&order=created_at.desc&limit=${safeLimit}` })) ?? [];
  }
  if (category === 'research') {
    const filter = cleanQ ? `&or=(query.ilike.${like},summary.ilike.${like})` : '';
    return (await supabaseRest<unknown[]>({ pathAndQuery: `research_entries?user_id=eq.${uid}${filter}&select=id,user_id,session_id,query,summary,provider,sources,created_at&order=created_at.desc&limit=${safeLimit}` })) ?? [];
  }
  const filter = cleanQ ? `&or=(title.ilike.${like},domain.ilike.${like},display_url.ilike.${like})` : '';
  return (await supabaseRest<unknown[]>({ pathAndQuery: `url_history?user_id=eq.${uid}${filter}&order=last_seen_at.desc&limit=${safeLimit}` })) ?? [];
}

export async function fetchHistoryCategoryCounts(userId: string): Promise<HistoryCountsSummary> {
  const uid = encodeURIComponent(userId);
  const [sessions, runs, research, urls, memories] = await Promise.all([
    supabaseRest<Array<{ id: string }>>({ pathAndQuery: `sessions?user_id=eq.${uid}&select=id` }),
    supabaseRest<Array<{ outcome: string; verification_verdict: string }>>({ pathAndQuery: `task_runs?user_id=eq.${uid}&select=outcome,verification_verdict` }),
    supabaseRest<Array<{ id: string }>>({ pathAndQuery: `research_entries?user_id=eq.${uid}&select=id` }),
    supabaseRest<Array<{ id: string }>>({ pathAndQuery: `url_history?user_id=eq.${uid}&select=id` }),
    supabaseRest<Array<{ id: string }>>({ pathAndQuery: `memories?user_id=eq.${uid}&select=id` }),
  ]);

  return {
    chats: sessions?.length ?? 0,
    successful: (runs ?? []).filter((r) => r.outcome === 'succeeded').length,
    errors: (runs ?? []).filter((r) => r.outcome === 'failed' || r.verification_verdict === 'error').length,
    verified: (runs ?? []).filter((r) => r.verification_verdict === 'verified' || r.verification_verdict === 'corrected').length,
    research: research?.length ?? 0,
    urls: urls?.length ?? 0,
    memories: memories?.length ?? 0,
  };
}

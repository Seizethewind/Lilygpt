import type { GmailCleanupCategory } from '../agentTypes/agentTypes.ts';

export const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export async function gmailFetch(path: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${GMAIL_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 403 && /insufficient|scope|permission/i.test(errText)) {
      throw new Error(
        'Google permission needs refresh: sign out and sign back in under Settings > Account to allow this Gmail action.'
      );
    }
    throw new Error(errText || `Gmail request failed (${res.status}).`);
  }
  return res;
}

export function isTrashScan(categories: GmailCleanupCategory[], customFilter: string): boolean {
  return categories.includes('oldTrash') || /\bin:trash\b/i.test(customFilter);
}

export function buildCleanupQuery(categories: GmailCleanupCategory[], customFilter: string): string {
  const extra = customFilter.trim();
  if (isTrashScan(categories, extra)) {
    const clauses: string[] = [];
    if (!/\bin:trash\b/i.test(extra)) clauses.push('in:trash');
    if (categories.includes('oldTrash') && !/\b(older_than|newer_than):/i.test(extra)) {
      clauses.push('older_than:30d');
    }
    if (extra) clauses.push(extra);
    return clauses.join(' ');
  }

  const clauses: string[] = [];
  if (categories.includes('promotions')) clauses.push('category:promotions');
  if (categories.includes('old30d')) clauses.push('older_than:30d');
  if (categories.includes('spam')) clauses.push('in:spam');
  if (categories.includes('socialUpdates')) clauses.push('(category:social OR category:updates)');

  const categoryExpr = clauses.length > 0 ? `(${clauses.join(' OR ')})` : '';
  return [categoryExpr, extra, '-in:trash'].filter(Boolean).join(' ');
}

export async function listGmailMessageIds(params: {
  token: string;
  query: string;
  includeSpamTrash: boolean;
  maxIds: number;
}): Promise<string[]> {
  const matchedIds: string[] = [];
  let pageToken: string | undefined;

  while (matchedIds.length < params.maxIds) {
    const searchParams = new URLSearchParams({
      q: params.query,
      maxResults: String(Math.min(250, params.maxIds - matchedIds.length)),
      includeSpamTrash: String(params.includeSpamTrash),
    });
    if (pageToken) searchParams.set('pageToken', pageToken);
    const listRes = await gmailFetch(`/messages?${searchParams.toString()}`, params.token);
    const data = (await listRes.json()) as {
      messages?: Array<{ id: string; threadId: string }>;
      nextPageToken?: string;
    };
    for (const m of data.messages ?? []) matchedIds.push(m.id);
    if (!data.nextPageToken || !(data.messages?.length)) break;
    pageToken = data.nextPageToken;
  }

  return matchedIds;
}

export async function listOldestGmailMessageIds(params: {
  token: string;
  query: string;
  includeSpamTrash: boolean;
  maxIds: number;
  maxPages?: number;
}): Promise<{ ids: string[]; truncated: boolean; scannedCount: number }> {
  const allIds: string[] = [];
  const maxPages = Math.min(30, Math.max(1, params.maxPages ?? 20));
  let pageToken: string | undefined;
  let pagesFetched = 0;

  while (pagesFetched < maxPages) {
    const searchParams = new URLSearchParams({
      q: params.query,
      maxResults: '500',
      includeSpamTrash: String(params.includeSpamTrash),
    });
    if (pageToken) searchParams.set('pageToken', pageToken);
    const listRes = await gmailFetch(`/messages?${searchParams.toString()}`, params.token);
    const data = (await listRes.json()) as {
      messages?: Array<{ id: string; threadId: string }>;
      nextPageToken?: string;
    };
    for (const m of data.messages ?? []) allIds.push(m.id);
    pagesFetched += 1;
    if (!data.nextPageToken || !(data.messages?.length)) {
      pageToken = undefined;
      break;
    }
    pageToken = data.nextPageToken;
  }

  const limit = Math.max(1, params.maxIds);
  const oldestTail = allIds.slice(-limit).reverse();
  return {
    ids: oldestTail,
    truncated: Boolean(pageToken),
    scannedCount: allIds.length,
  };
}

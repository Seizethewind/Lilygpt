import type { GmailCleanupCategory, GmailMessagePreview } from '../agentTypes/agentTypes.ts';

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

async function gmailFetch(path: string, token: string, init?: RequestInit): Promise<Response> {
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
    throw new Error(errText || `Gmail request failed (${res.status}).`);
  }
  return res;
}

function isTrashScan(categories: GmailCleanupCategory[], customFilter: string): boolean {
  return categories.includes('oldTrash') || /\bin:trash\b/i.test(customFilter);
}

function buildCleanupQuery(categories: GmailCleanupCategory[], customFilter: string): string {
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

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeSubject(subject: string): string {
  const bytes = new TextEncoder().encode(subject);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

/** Strips CR/LF so a header value can never inject extra MIME headers. */
function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function getHeader(headers: Array<{ name: string; value: string }>, target: string): string {
  return headers.find((h) => h.name.toLowerCase() === target.toLowerCase())?.value ?? '';
}

export async function runGoogleGmailAction(
  op:
    | { mode: 'scan'; token: string; categories: GmailCleanupCategory[]; customFilter: string; maxIds?: number }
    | { mode: 'trash'; token: string; messageIds: string[] }
    | { mode: 'deletePermanent'; token: string; messageIds: string[] }
    | { mode: 'send'; token: string; to: string; subject: string; body: string }
): Promise<{
  matchedIds?: string[];
  previews?: GmailMessagePreview[];
  trashedCount?: number;
  deletedCount?: number;
  messageId?: string;
}> {
  if (op.mode === 'scan') {
    const query = buildCleanupQuery(op.categories, op.customFilter);
    const includeSpamTrash = op.categories.includes('spam') || isTrashScan(op.categories, op.customFilter);
    const maxIds = op.maxIds ?? 1000;
    const matchedIds: string[] = [];
    let pageToken: string | undefined;

    while (matchedIds.length < maxIds) {
      const params = new URLSearchParams({
        q: query,
        maxResults: String(Math.min(250, maxIds - matchedIds.length)),
        includeSpamTrash: String(includeSpamTrash),
      });
      if (pageToken) params.set('pageToken', pageToken);
      const listRes = await gmailFetch(`/messages?${params.toString()}`, op.token);
      const data = (await listRes.json()) as {
        messages?: Array<{ id: string; threadId: string }>;
        nextPageToken?: string;
      };
      for (const m of data.messages ?? []) matchedIds.push(m.id);
      if (!data.nextPageToken || !(data.messages?.length)) break;
      pageToken = data.nextPageToken;
    }

    const previewIds = matchedIds.slice(0, 40);
    const previews: GmailMessagePreview[] = [];
    for (let i = 0; i < previewIds.length; i += 10) {
      const chunk = previewIds.slice(i, i + 10);
      const batch = await Promise.all(
        chunk.map(async (id) => {
          const msgRes = await gmailFetch(
            `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
            op.token
          );
          const msg = (await msgRes.json()) as {
            id: string;
            threadId: string;
            snippet?: string;
            payload?: { headers?: Array<{ name: string; value: string }> };
          };
          const headers = msg.payload?.headers ?? [];
          return {
            id: msg.id,
            threadId: msg.threadId,
            sender: getHeader(headers, 'From') || 'Unknown sender',
            subject: getHeader(headers, 'Subject') || '(No subject)',
            snippet: msg.snippet ?? '',
            date: getHeader(headers, 'Date'),
            selected: true,
          };
        })
      );
      previews.push(...batch);
    }

    return { matchedIds, previews };
  }

  if (op.mode === 'trash') {
    let trashedCount = 0;
    for (let i = 0; i < op.messageIds.length; i += 1000) {
      const ids = op.messageIds.slice(i, i + 1000);
      await gmailFetch('/messages/batchModify', op.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids,
          addLabelIds: ['TRASH'],
          removeLabelIds: ['INBOX', 'SPAM', 'UNREAD'],
        }),
      });
      trashedCount += ids.length;
    }
    return { trashedCount };
  }

  if (op.mode === 'deletePermanent') {
    let deletedCount = 0;
    for (let i = 0; i < op.messageIds.length; i += 1000) {
      const ids = op.messageIds.slice(i, i + 1000);
      await gmailFetch('/messages/batchDelete', op.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      deletedCount += ids.length;
    }
    return { deletedCount };
  }

  const rawMime = [
    `To: ${sanitizeHeaderValue(op.to)}`,
    `Subject: ${encodeMimeSubject(op.subject.trim() || '(No subject)')}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    op.body,
  ].join('\r\n');

  const sendRes = await gmailFetch('/messages/send', op.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: toBase64Url(rawMime) }),
  });
  const sent = (await sendRes.json()) as { id?: string };
  return { messageId: sent.id };
}

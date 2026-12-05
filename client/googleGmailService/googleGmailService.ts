import type { GmailCleanupCategory, GmailMessagePreview } from '../agentTypes/agentTypes.ts';
import { fetchGmailPreviewsBatch } from '../fetchGmailPreviewsBatch/fetchGmailPreviewsBatch.ts';
import {
  buildCleanupQuery,
  gmailFetch,
  isTrashScan,
  listGmailMessageIds,
  listOldestGmailMessageIds,
} from '../googleGmailQuery/googleGmailQuery.ts';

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

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function runGoogleGmailAction(
  op:
    | {
        mode: 'scan';
        token: string;
        categories: GmailCleanupCategory[];
        customFilter: string;
        maxIds?: number;
        sort?: 'newest' | 'oldest';
      }
    | { mode: 'trash'; token: string; messageIds: string[]; query?: string }
    | { mode: 'deletePermanent'; token: string; messageIds: string[]; query?: string }
    | { mode: 'send'; token: string; to: string; subject: string; body: string }
): Promise<{
  matchedIds?: string[];
  previews?: GmailMessagePreview[];
  trashedCount?: number;
  deletedCount?: number;
  messageId?: string;
  truncated?: boolean;
}> {
  if (op.mode === 'scan') {
    const query = buildCleanupQuery(op.categories, op.customFilter);
    const includeSpamTrash = op.categories.includes('spam') || isTrashScan(op.categories, op.customFilter);
    let matchedIds: string[];
    let truncated = false;

    if (op.sort === 'oldest') {
      const oldest = await listOldestGmailMessageIds({
        token: op.token,
        query,
        includeSpamTrash,
        maxIds: op.maxIds ?? 20,
      });
      matchedIds = oldest.ids;
      truncated = oldest.truncated;
    } else {
      matchedIds = await listGmailMessageIds({
        token: op.token,
        query,
        includeSpamTrash,
        maxIds: op.maxIds ?? 1000,
      });
    }

    const previewIds = matchedIds.slice(0, 40);
    const previews = await fetchGmailPreviewsBatch(previewIds, op.token);
    return { matchedIds, previews, truncated };
  }

  if (op.mode === 'trash') {
    let targetIds = op.messageIds;
    if (targetIds.length === 0 && op.query?.trim()) {
      const safeQuery = /\b-?in:trash\b/i.test(op.query) ? op.query.trim() : `${op.query.trim()} -in:trash`;
      targetIds = await listGmailMessageIds({
        token: op.token,
        query: safeQuery,
        includeSpamTrash: /\bin:spam\b/i.test(safeQuery),
        maxIds: 1000,
      });
    }
    let trashedCount = 0;
    for (let i = 0; i < targetIds.length; i += 1000) {
      const ids = targetIds.slice(i, i + 1000);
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
    let targetIds = op.messageIds;
    if (targetIds.length === 0 && op.query?.trim()) {
      const trimmed = op.query.trim();
      const safeTrashQuery = /\bin:trash\b/i.test(trimmed) ? trimmed : `in:trash ${trimmed}`;
      targetIds = await listGmailMessageIds({
        token: op.token,
        query: safeTrashQuery,
        includeSpamTrash: true,
        maxIds: 1000,
      });
    }
    let deletedCount = 0;
    for (let i = 0; i < targetIds.length; i += 1000) {
      const ids = targetIds.slice(i, i + 1000);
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

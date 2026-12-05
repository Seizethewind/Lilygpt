import { gmailFetch } from '../googleGmailQuery/googleGmailQuery.ts';

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

function decodeBase64Url(data?: string): string {
  if (!data) return '';
  try {
    const norm = data.replace(/-/g, '+').replace(/_/g, '/');
    const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
    const binary = atob(norm + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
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

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function extractBodyText(payload?: GmailPart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  if (payload.parts?.length) {
    for (const part of payload.parts) {
      const text = extractBodyText(part);
      if (text) return text;
    }
  }
  if (payload.body?.data) {
    const raw = decodeBase64Url(payload.body.data);
    return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function readHeader(headers: Array<{ name: string; value: string }> | undefined, name: string): string {
  return headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
}

export async function readGmailMessageOrThread(params: {
  token: string;
  messageId?: string;
  threadId?: string;
}): Promise<{ messages: Array<{ id: string; threadId: string; from: string; to: string; subject: string; date: string; messageIdHeader: string; body: string }> }> {
  if (params.threadId?.trim()) {
    const res = await gmailFetch(`/threads/${encodeURIComponent(params.threadId.trim())}?format=full`, params.token);
    const data = (await res.json()) as {
      messages?: Array<{
        id: string;
        threadId: string;
        snippet?: string;
        payload?: GmailPart & { headers?: Array<{ name: string; value: string }> };
      }>;
    };
    return {
      messages: (data.messages ?? []).slice(0, 10).map((m) => ({
        id: m.id,
        threadId: m.threadId,
        from: readHeader(m.payload?.headers, 'From'),
        to: readHeader(m.payload?.headers, 'To'),
        subject: readHeader(m.payload?.headers, 'Subject') || '(No subject)',
        date: readHeader(m.payload?.headers, 'Date'),
        messageIdHeader: readHeader(m.payload?.headers, 'Message-ID'),
        body: (extractBodyText(m.payload) || m.snippet || '').slice(0, 4000),
      })),
    };
  }

  if (!params.messageId?.trim()) {
    throw new Error('messageId or threadId is required for gmail_read.');
  }
  const res = await gmailFetch(`/messages/${encodeURIComponent(params.messageId.trim())}?format=full`, params.token);
  const m = (await res.json()) as {
    id: string;
    threadId: string;
    snippet?: string;
    payload?: GmailPart & { headers?: Array<{ name: string; value: string }> };
  };
  return {
    messages: [
      {
        id: m.id,
        threadId: m.threadId,
        from: readHeader(m.payload?.headers, 'From'),
        to: readHeader(m.payload?.headers, 'To'),
        subject: readHeader(m.payload?.headers, 'Subject') || '(No subject)',
        date: readHeader(m.payload?.headers, 'Date'),
        messageIdHeader: readHeader(m.payload?.headers, 'Message-ID'),
        body: (extractBodyText(m.payload) || m.snippet || '').slice(0, 6000),
      },
    ],
  };
}

function buildMimePayload(params: { to: string; subject: string; body: string; inReplyTo?: string }): string {
  const headers = [
    `To: ${sanitizeHeaderValue(params.to)}`,
    `Subject: ${encodeMimeSubject(params.subject.trim() || '(No subject)')}`,
    ...(params.inReplyTo?.trim()
      ? [`In-Reply-To: ${sanitizeHeaderValue(params.inReplyTo)}`, `References: ${sanitizeHeaderValue(params.inReplyTo)}`]
      : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    params.body,
  ];
  return toBase64Url(headers.join('\r\n'));
}

export async function replyGmailMessage(params: {
  token: string;
  threadId: string;
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
}): Promise<{ id: string; threadId: string }> {
  const subject = /^re:/i.test(params.subject.trim()) ? params.subject.trim() : `Re: ${params.subject.trim() || '(No subject)'}`;
  const raw = buildMimePayload({ to: params.to, subject, body: params.body, inReplyTo: params.inReplyTo });
  const res = await gmailFetch('/messages/send', params.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw, threadId: params.threadId }),
  });
  const sent = (await res.json()) as { id?: string; threadId?: string };
  return { id: sent.id ?? 'ok', threadId: sent.threadId ?? params.threadId };
}

export async function saveGmailDraft(params: {
  token: string;
  to: string;
  subject: string;
  body: string;
  threadId?: string;
}): Promise<{ draftId: string }> {
  const raw = buildMimePayload({ to: params.to, subject: params.subject, body: params.body });
  const res = await gmailFetch('/drafts', params.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        raw,
        ...(params.threadId?.trim() ? { threadId: params.threadId.trim() } : {}),
      },
    }),
  });
  const saved = (await res.json()) as { id?: string };
  return { draftId: saved.id ?? 'ok' };
}

export async function archiveGmailMessages(params: {
  token: string;
  messageIds: string[];
  markRead?: boolean;
}): Promise<{ archivedCount: number }> {
  const removeLabelIds = params.markRead ? ['INBOX', 'UNREAD'] : ['INBOX'];
  let archivedCount = 0;
  for (let i = 0; i < params.messageIds.length; i += 1000) {
    const ids = params.messageIds.slice(i, i + 1000);
    await gmailFetch('/messages/batchModify', params.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, removeLabelIds }),
    });
    archivedCount += ids.length;
  }
  return { archivedCount };
}

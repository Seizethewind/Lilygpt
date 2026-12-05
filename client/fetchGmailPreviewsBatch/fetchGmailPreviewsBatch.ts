import type { GmailMessagePreview } from '../agentTypes/agentTypes.ts';
import { gmailFetch } from '../googleGmailQuery/googleGmailQuery.ts';

const GMAIL_BATCH_URL = 'https://gmail.googleapis.com/batch/gmail/v1';

interface RawGmailMetadata {
  id: string;
  threadId?: string;
  snippet?: string;
  payload?: { headers?: Array<{ name: string; value: string }> };
}

function getHeader(headers: Array<{ name: string; value: string }>, target: string): string {
  return headers.find((h) => h.name.toLowerCase() === target.toLowerCase())?.value ?? '';
}

function toClientPreview(msg: RawGmailMetadata): GmailMessagePreview {
  const headers = msg.payload?.headers ?? [];
  return {
    id: msg.id,
    threadId: msg.threadId ?? msg.id,
    sender: getHeader(headers, 'From') || 'Unknown sender',
    subject: getHeader(headers, 'Subject') || '(No subject)',
    snippet: msg.snippet ?? '',
    date: getHeader(headers, 'Date'),
    selected: true,
  };
}

function buildBatchBody(ids: string[], boundary: string): string {
  const parts = ids.map(
    (id, idx) =>
      `--${boundary}\r\nContent-Type: application/http\r\nContent-ID: <item-${idx}>\r\n\r\n` +
      `GET /gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date\r\n\r\n`
  );
  return `${parts.join('')}--${boundary}--\r\n`;
}

function parseMultipartPreviews(raw: string, contentType: string, ids: string[]): GmailMessagePreview[] {
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  const boundary = match?.[1] ?? match?.[2];
  if (!boundary) return [];

  const byId = new Map<string, GmailMessagePreview>();
  for (const chunk of raw.split(`--${boundary}`)) {
    if (!chunk.trim() || chunk.trim() === '--') continue;
    const outerSep = chunk.indexOf('\r\n\r\n') >= 0 ? '\r\n\r\n' : '\n\n';
    const outerIdx = chunk.indexOf(outerSep);
    if (outerIdx < 0) continue;

    const httpBlock = chunk.slice(outerIdx + outerSep.length);
    const innerSep = httpBlock.indexOf('\r\n\r\n') >= 0 ? '\r\n\r\n' : '\n\n';
    const innerIdx = httpBlock.indexOf(innerSep);
    if (innerIdx < 0) continue;

    const statusLine = httpBlock.slice(0, innerIdx).split(/\r?\n/)[0] ?? '';
    if (!/\s2\d\d\s/.test(statusLine)) continue;

    const body = httpBlock.slice(innerIdx + innerSep.length).trim();
    if (!body.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(body) as RawGmailMetadata;
      if (parsed.id) byId.set(parsed.id, toClientPreview(parsed));
    } catch {
      // Ignore malformed batch part.
    }
  }

  return ids.map((id) => byId.get(id)).filter((item): item is GmailMessagePreview => Boolean(item));
}

export async function fetchGmailPreviewsBatch(ids: string[], token: string): Promise<GmailMessagePreview[]> {
  if (ids.length === 0) return [];
  const boundary = `lily_client_${Date.now().toString(36)}`;

  try {
    const res = await fetch(GMAIL_BATCH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/mixed; boundary="${boundary}"`,
      },
      body: buildBatchBody(ids, boundary),
    });

    if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
    if (res.ok) {
      const text = await res.text();
      const parsed = parseMultipartPreviews(text, res.headers.get('content-type') ?? '', ids);
      if (parsed.length > 0) return parsed;
    } else if (res.status === 403) {
      const errText = await res.text().catch(() => '');
      if (/insufficient|scope|permission/i.test(errText)) {
        throw new Error(
          'Google permission needs refresh: sign out and sign back in under Settings > Account to allow this Gmail action.'
        );
      }
    }
  } catch (err) {
    if (err instanceof Error && (err.message === 'GOOGLE_TOKEN_EXPIRED' || /permission/i.test(err.message))) {
      throw err;
    }
  }

  const previews: GmailMessagePreview[] = [];
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    const batch = await Promise.all(
      chunk.map(async (id) => {
        const msgRes = await gmailFetch(
          `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
          token
        );
        return toClientPreview((await msgRes.json()) as RawGmailMetadata);
      })
    );
    previews.push(...batch);
  }
  return previews;
}

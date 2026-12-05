const GMAIL_BATCH_URL = 'https://gmail.googleapis.com/batch/gmail/v1';

export interface ServerGmailPreview {
  id: string;
  from: string;
  sender: string;
  subject: string;
  date: string;
  snippet: string;
}

interface RawGmailMetadata {
  id?: string;
  snippet?: string;
  payload?: { headers?: Array<{ name: string; value: string }> };
}

function toPreview(msg: RawGmailMetadata, fallbackId: string): ServerGmailPreview {
  const headers = Array.isArray(msg.payload?.headers) ? msg.payload.headers : [];
  const find = (name: string) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
  const from = find('From') || 'Unknown sender';
  return {
    id: String(msg.id ?? fallbackId),
    from,
    sender: from,
    subject: find('Subject') || '(No subject)',
    date: find('Date'),
    snippet: String(msg.snippet ?? '').slice(0, 220),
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

function parseMultipartBatch(raw: string, contentType: string, ids: string[]): ServerGmailPreview[] {
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  const boundary = match?.[1] ?? match?.[2];
  if (!boundary) return [];

  const byId = new Map<string, ServerGmailPreview>();
  const chunks = raw.split(`--${boundary}`);
  for (const chunk of chunks) {
    if (!chunk.trim() || chunk.trim() === '--') continue;
    const outerSplit = chunk.indexOf('\r\n\r\n') >= 0 ? '\r\n\r\n' : '\n\n';
    const outerIdx = chunk.indexOf(outerSplit);
    if (outerIdx < 0) continue;

    const httpBlock = chunk.slice(outerIdx + outerSplit.length);
    const innerSplit = httpBlock.indexOf('\r\n\r\n') >= 0 ? '\r\n\r\n' : '\n\n';
    const innerIdx = httpBlock.indexOf(innerSplit);
    if (innerIdx < 0) continue;

    const statusLine = httpBlock.slice(0, innerIdx).split(/\r?\n/)[0] ?? '';
    if (!/\s2\d\d\s/.test(statusLine)) continue;

    const jsonText = httpBlock.slice(innerIdx + innerSplit.length).trim();
    if (!jsonText.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(jsonText) as RawGmailMetadata;
      if (parsed.id) byId.set(parsed.id, toPreview(parsed, parsed.id));
    } catch {
      // Ignore malformed batch part.
    }
  }

  return ids.map((id) => byId.get(id)).filter((item): item is ServerGmailPreview => Boolean(item));
}

export async function fetchGmailMetadataBatch(
  ids: string[],
  token: string,
  fallbackGet: (url: string, authToken: string) => Promise<Record<string, unknown>>
): Promise<ServerGmailPreview[]> {
  if (ids.length === 0) return [];
  const boundary = `lily_batch_${Date.now().toString(36)}`;

  try {
    const res = await fetch(GMAIL_BATCH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/mixed; boundary="${boundary}"`,
      },
      body: buildBatchBody(ids, boundary),
    });

    if (res.status === 401) {
      throw new Error('Google access token expired. Re-sign in from Settings > Account.');
    }
    if (res.ok) {
      const text = await res.text();
      const parsed = parseMultipartBatch(text, res.headers.get('content-type') ?? '', ids);
      if (parsed.length > 0) return parsed;
    } else if (res.status === 403) {
      const errText = await res.text().catch(() => '');
      if (/insufficient|scope|permission/i.test(errText)) {
        throw new Error('Google permission needs refresh: sign out and sign back in under Settings > Account.');
      }
    }
  } catch (err) {
    if (err instanceof Error && /expired|permission/i.test(err.message)) throw err;
  }

  const previews: ServerGmailPreview[] = [];
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    const batch = await Promise.all(
      chunk.map(async (id) => {
        const msg = (await fallbackGet(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
          token
        )) as RawGmailMetadata;
        return toPreview(msg, id);
      })
    );
    previews.push(...batch);
  }
  return previews;
}

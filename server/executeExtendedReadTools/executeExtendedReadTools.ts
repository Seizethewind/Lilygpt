const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const CAL_API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const TASKS_API = 'https://tasks.googleapis.com/tasks/v1/users/@me/lists/@default/tasks';

type GoogleGetFn = (url: string, token: string) => Promise<Record<string, unknown>>;

function decodeBase64UrlUtf8(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(data.length / 4) * 4, '=');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function extractBodyText(payload: Record<string, unknown> | undefined): string {
  if (!payload) return '';
  const body = payload.body as { data?: string } | undefined;
  const mime = String(payload.mimeType ?? '');
  if (body?.data && mime === 'text/plain') return decodeBase64UrlUtf8(body.data);
  const parts = Array.isArray(payload.parts) ? (payload.parts as Array<Record<string, unknown>>) : [];
  for (const part of parts) {
    const plain = extractBodyText(part);
    if (plain) return plain;
  }
  if (body?.data) {
    const raw = decodeBase64UrlUtf8(body.data);
    return mime === 'text/html'
      ? raw.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<[^>]+>/gi, ' ').replace(/\s+/g, ' ').trim()
      : raw;
  }
  return '';
}

function readHeaders(payload: Record<string, unknown> | undefined) {
  const list = Array.isArray(payload?.headers) ? (payload.headers as Array<{ name: string; value: string }>) : [];
  const get = (name: string) => list.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
  return {
    from: get('From'),
    to: get('To'),
    subject: get('Subject') || '(No subject)',
    date: get('Date'),
    messageIdHeader: get('Message-ID') || get('Message-Id'),
  };
}

async function readGmailMessageOrThread(args: Record<string, unknown>, token: string, googleGet: GoogleGetFn) {
  const threadId = String(args.threadId ?? '').trim();
  const messageId = String(args.messageId ?? '').trim();
  if (!threadId && !messageId) throw new Error('Provide messageId or threadId to gmail_read.');

  if (threadId) {
    const data = await googleGet(`${GMAIL_API}/threads/${encodeURIComponent(threadId)}?format=full`, token);
    const msgs = Array.isArray(data.messages) ? (data.messages as Array<Record<string, unknown>>) : [];
    const formatted = msgs.slice(-6).map((m) => {
      const payload = m.payload as Record<string, unknown> | undefined;
      return { id: String(m.id ?? ''), ...readHeaders(payload), body: extractBodyText(payload).slice(0, 4000) };
    });
    return { output: { threadId, messages: formatted }, summary: `Read Gmail thread (${formatted.length} message(s))` };
  }

  const msg = await googleGet(`${GMAIL_API}/messages/${encodeURIComponent(messageId)}?format=full`, token);
  const payload = msg.payload as Record<string, unknown> | undefined;
  const headers = readHeaders(payload);
  return {
    output: { id: String(msg.id ?? messageId), threadId: String(msg.threadId ?? ''), ...headers, body: extractBodyText(payload).slice(0, 8000) },
    summary: `Read Gmail message "${headers.subject}"`,
  };
}

async function searchDriveFiles(args: Record<string, unknown>, token: string, googleGet: GoogleGetFn) {
  const queryText = String(args.query ?? '').trim().replace(/'/g, "\\'");
  const q = queryText ? `trashed=false and (name contains '${queryText}' or fullText contains '${queryText}')` : 'trashed=false';
  const maxResults = Math.min(25, Math.max(1, Number(args.maxResults ?? 15) || 15));
  const data = await googleGet(
    `${DRIVE_API}?q=${encodeURIComponent(q)}&orderBy=modifiedTime desc&pageSize=${maxResults}&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)`,
    token
  );
  const files = Array.isArray(data.files) ? data.files : [];
  return { output: { query: String(args.query ?? ''), files }, summary: `Found ${files.length} Google Drive file(s)` };
}

async function readDriveFileContent(args: Record<string, unknown>, token: string) {
  const fileId = String(args.fileId ?? '').trim();
  if (!fileId) throw new Error('fileId is required for drive_read_file.');
  const metaRes = await fetch(`${DRIVE_API}/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (metaRes.status === 401) throw new Error('Google access token expired. Re-sign in from Settings > Account.');
  if (!metaRes.ok) throw new Error(await metaRes.text().catch(() => `Drive metadata failed (${metaRes.status}).`));
  const meta = (await metaRes.json()) as { id: string; name: string; mimeType: string };

  const exportMime =
    meta.mimeType === 'application/vnd.google-apps.document' || meta.mimeType === 'application/vnd.google-apps.presentation'
      ? 'text/plain'
      : meta.mimeType === 'application/vnd.google-apps.spreadsheet'
        ? 'text/csv'
        : null;

  if (!exportMime && !/^(text\/|application\/(json|xml|csv|javascript))/.test(meta.mimeType)) {
    return {
      output: { ...meta, readable: false, note: 'Binary file (e.g. PDF/image). Download and attach it in Chat for full vision inspection.' },
      summary: `Inspected metadata for binary Drive file "${meta.name}"`,
    };
  }

  const contentUrl = exportMime
    ? `${DRIVE_API}/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(exportMime)}`
    : `${DRIVE_API}/${encodeURIComponent(fileId)}?alt=media`;
  const textRes = await fetch(contentUrl, { headers: { Authorization: `Bearer ${token}` } });
  if (!textRes.ok) throw new Error(`Failed reading Drive file (${textRes.status}).`);
  const content = (await textRes.text()).slice(0, 14000);
  return { output: { ...meta, readable: true, content }, summary: `Read Drive file "${meta.name}" (${content.length} chars)` };
}

async function listCalendarEvents(args: Record<string, unknown>, token: string, googleGet: GoogleGetFn) {
  const now = new Date();
  const timeMin = typeof args.timeMin === 'string' && args.timeMin.trim() ? args.timeMin.trim() : now.toISOString();
  const defaultMax = new Date(now.getTime() + 7 * 86400_000).toISOString();
  const timeMax = typeof args.timeMax === 'string' && args.timeMax.trim() ? args.timeMax.trim() : defaultMax;
  const params = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: String(Math.min(30, Number(args.maxResults ?? 20) || 20)) });
  if (typeof args.q === 'string' && args.q.trim()) params.set('q', args.q.trim());
  const data = await googleGet(`${CAL_API}?${params.toString()}`, token);
  const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
  const events = items.map((e) => ({
    id: String(e.id ?? ''),
    summary: String(e.summary ?? '(Untitled event)'),
    start: String(((e.start as { dateTime?: string; date?: string } | undefined)?.dateTime ?? (e.start as { date?: string } | undefined)?.date ?? '')),
    end: String(((e.end as { dateTime?: string; date?: string } | undefined)?.dateTime ?? (e.end as { date?: string } | undefined)?.date ?? '')),
    location: e.location ? String(e.location) : undefined,
  }));
  return { output: { timeMin, timeMax, events }, summary: `Listed ${events.length} Calendar event(s)` };
}

async function listGoogleTasks(args: Record<string, unknown>, token: string, googleGet: GoogleGetFn) {
  const showCompleted = Boolean(args.showCompleted);
  const params = new URLSearchParams({ showCompleted: String(showCompleted), showHidden: 'false', maxResults: '40' });
  const data = await googleGet(`${TASKS_API}?${params.toString()}`, token);
  const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
  const tasks = items.map((t) => ({
    id: String(t.id ?? ''),
    title: String(t.title ?? '(Untitled task)'),
    notes: t.notes ? String(t.notes) : undefined,
    due: t.due ? String(t.due) : undefined,
    status: String(t.status ?? 'needsAction'),
  }));
  return { output: { tasks }, summary: `Listed ${tasks.length} Google Task(s)` };
}

export async function executeExtendedReadTools(
  name: string,
  args: Record<string, unknown>,
  token: string,
  googleGet: GoogleGetFn
): Promise<{ output: Record<string, unknown>; summary: string } | null> {
  if (name === 'gmail_read') return readGmailMessageOrThread(args, token, googleGet);
  if (name === 'drive_search') return searchDriveFiles(args, token, googleGet);
  if (name === 'drive_read_file') return readDriveFileContent(args, token);
  if (name === 'calendar_list') return listCalendarEvents(args, token, googleGet);
  if (name === 'tasks_list') return listGoogleTasks(args, token, googleGet);
  return null;
}

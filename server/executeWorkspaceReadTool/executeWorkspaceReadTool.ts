const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const APP_FOLDER_NAME = 'Lilygpt';

async function googleGet(url: string, token: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    throw new Error('Google access token expired. Re-sign in from Settings > Account.');
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    if (res.status === 403 && /insufficient|scope|permission/i.test(text)) {
      throw new Error(
        'Google permission needs refresh: sign out and sign back in under Settings > Account.'
      );
    }
    throw new Error(text || `Google API failed (${res.status}).`);
  }
  return (await res.json()) as Record<string, unknown>;
}

async function scanGmail(args: Record<string, unknown>, token: string) {
  const rawCats = Array.isArray(args.categories) ? args.categories.map(String) : [];
  const customFilter = typeof args.customFilter === 'string' ? args.customFilter.trim() : '';
  const isTrashTarget = rawCats.includes('oldTrash') || /\bin:trash\b/i.test(customFilter);

  let query = '';
  if (isTrashTarget) {
    const trashParts: string[] = [];
    if (!/\bin:trash\b/i.test(customFilter)) trashParts.push('in:trash');
    if (rawCats.includes('oldTrash') && !/\b(older_than|newer_than):/i.test(customFilter)) {
      trashParts.push('older_than:30d');
    }
    if (customFilter) trashParts.push(customFilter);
    query = trashParts.join(' ');
  } else {
    const clauses: string[] = [];
    if (rawCats.includes('promotions')) clauses.push('category:promotions');
    if (rawCats.includes('old30d')) clauses.push('older_than:30d');
    if (rawCats.includes('spam')) clauses.push('in:spam');
    if (rawCats.includes('socialUpdates')) clauses.push('(category:social OR category:updates)');

    const categoryExpr = clauses.length > 0 ? `(${clauses.join(' OR ')})` : '';
    query = [categoryExpr, customFilter, '-in:trash'].filter(Boolean).join(' ') || 'in:inbox';
  }

  const maxResults = Math.min(100, Math.max(1, Number(args.maxResults ?? 40) || 40));

  const params = new URLSearchParams({
    q: query,
    maxResults: String(maxResults),
    includeSpamTrash: String(rawCats.includes('spam') || isTrashTarget),
  });
  const listData = await googleGet(`${GMAIL_API}/messages?${params.toString()}`, token);
  const refs = Array.isArray(listData.messages) ? (listData.messages as Array<{ id: string }>) : [];
  const matchedIds = refs.map((r) => r.id);

  const previews = await Promise.all(
    refs.slice(0, 20).map(async (ref) => {
      const msg = await googleGet(
        `${GMAIL_API}/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        token
      );
      const headers = Array.isArray((msg.payload as { headers?: unknown[] } | undefined)?.headers)
        ? ((msg.payload as { headers: Array<{ name: string; value: string }> }).headers)
        : [];
      const findHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
      const from = findHeader('From') || 'Unknown sender';
      return {
        id: String(msg.id ?? ref.id),
        from,
        sender: from,
        subject: findHeader('Subject') || '(No subject)',
        date: findHeader('Date'),
        snippet: String(msg.snippet ?? '').slice(0, 220),
      };
    })
  );

  return {
    output: { query, totalMatched: matchedIds.length, matchedIds, previews },
    summary: `Scanned Gmail (${matchedIds.length} match${matchedIds.length === 1 ? '' : 'es'})`,
  };
}

async function listDriveBackups(token: string) {
  const folderQuery = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${APP_FOLDER_NAME}' and trashed=false`
  );
  const folderRes = await googleGet(`${DRIVE_API}?q=${folderQuery}&fields=files(id,name)&pageSize=1`, token);
  const folders = Array.isArray(folderRes.files) ? (folderRes.files as Array<{ id: string }>) : [];
  if (folders.length === 0) {
    return { output: { files: [] }, summary: 'No Lilygpt folder backups found in Drive' };
  }
  const q = encodeURIComponent(`'${folders[0].id}' in parents and trashed=false`);
  const listRes = await googleGet(
    `${DRIVE_API}?q=${q}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,size)&pageSize=25`,
    token
  );
  const files = Array.isArray(listRes.files) ? listRes.files : [];
  return {
    output: { folderId: folders[0].id, files },
    summary: `Listed ${files.length} Drive backup file(s)`,
  };
}

async function readDriveBackup(args: Record<string, unknown>, token: string) {
  const fileId = String(args.fileId ?? '').trim();
  if (!fileId) throw new Error('fileId is required for drive_read_backup.');
  const data = await googleGet(`${DRIVE_API}/${encodeURIComponent(fileId)}?alt=media`, token);
  const sessions = Array.isArray(data.sessions) ? data.sessions : [];
  const customTools = Array.isArray(data.customTools) ? data.customTools : [];
  const episodic = Array.isArray(data.episodicExamples) ? data.episodicExamples : [];
  return {
    output: {
      fileId,
      exportedAt: data.exportedAt ?? null,
      sessionCount: sessions.length,
      sessionTitles: sessions.slice(0, 10).map((s: Record<string, unknown>) => String(s.title ?? 'Session')),
      customToolCount: customTools.length,
      episodicMemoryCount: episodic.length,
    },
    summary: `Inspected Drive backup (${sessions.length} session(s), ${customTools.length} tool(s))`,
  };
}

export async function executeWorkspaceReadTool(
  name: string,
  args: Record<string, unknown>,
  googleAccessToken?: string
): Promise<{ output: Record<string, unknown>; summary: string }> {
  const token = googleAccessToken?.trim();
  if (!token) {
    throw new Error('Google Workspace sign-in token is missing. Re-authenticate in Settings > Account.');
  }
  if (name === 'gmail_scan') return scanGmail(args, token);
  if (name === 'drive_list') return listDriveBackups(token);
  if (name === 'drive_read_backup') return readDriveBackup(args, token);
  throw new Error(`Unsupported read-only workspace tool: ${name}`);
}

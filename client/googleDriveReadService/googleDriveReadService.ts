const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';

export interface DriveSearchFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
}

async function driveReadFetch(url: string, token: string): Promise<Response> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 403 && /insufficient|scope|permission/i.test(errText)) {
      throw new Error(
        'Google permission needs refresh: sign out and sign back in under Settings > Account to allow Drive read search.'
      );
    }
    throw new Error(errText || `Google Drive request failed (${res.status}).`);
  }
  return res;
}

export async function searchDriveFiles(params: {
  token: string;
  query?: string;
  maxResults?: number;
}): Promise<DriveSearchFileItem[]> {
  const raw = (params.query ?? '').trim().replace(/'/g, "\\'");
  const q = raw
    ? `trashed = false and (name contains '${raw}' or fullText contains '${raw}')`
    : 'trashed = false';
  const sp = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: String(Math.min(25, Math.max(1, params.maxResults ?? 12))),
  });
  const res = await driveReadFetch(`${DRIVE_FILES_API}?${sp.toString()}`, params.token);
  const data = (await res.json()) as { files?: DriveSearchFileItem[] };
  return data.files ?? [];
}

export async function readDriveFileContent(params: {
  token: string;
  fileId: string;
}): Promise<{ id: string; name: string; mimeType: string; content: string; truncated: boolean }> {
  const metaRes = await driveReadFetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(params.fileId)}?fields=id,name,mimeType`,
    params.token
  );
  const meta = (await metaRes.json()) as { id: string; name: string; mimeType: string };

  let exportMime = '';
  if (meta.mimeType === 'application/vnd.google-apps.document') exportMime = 'text/plain';
  else if (meta.mimeType === 'application/vnd.google-apps.spreadsheet') exportMime = 'text/csv';
  else if (meta.mimeType === 'application/vnd.google-apps.presentation') exportMime = 'text/plain';

  const contentUrl = exportMime
    ? `${DRIVE_FILES_API}/${encodeURIComponent(meta.id)}/export?mimeType=${encodeURIComponent(exportMime)}`
    : `${DRIVE_FILES_API}/${encodeURIComponent(meta.id)}?alt=media`;

  const bodyRes = await driveReadFetch(contentUrl, params.token);
  const text = await bodyRes.text();
  const truncated = text.length > 12000;
  return {
    id: meta.id,
    name: meta.name,
    mimeType: meta.mimeType,
    content: text.slice(0, 12000),
    truncated,
  };
}

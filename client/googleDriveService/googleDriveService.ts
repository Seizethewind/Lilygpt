import type { DriveBackupFile, WorkspaceBackupBundle } from '../agentTypes/agentTypes.ts';
import { validateWorkspaceBundle } from '../parseWorkspaceBackupFile/parseWorkspaceBackupFile.ts';

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const APP_FOLDER_NAME = 'Lilygpt';

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new Error('GOOGLE_TOKEN_EXPIRED');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Google Drive request failed (${res.status}).`);
  }
  return res;
}

async function ensureAppFolderId(token: string): Promise<string> {
  const query = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${APP_FOLDER_NAME}' and trashed=false`
  );
  const searchRes = await driveFetch(`${DRIVE_API}?q=${query}&fields=files(id,name)&pageSize=1`, token);
  const data = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await driveFetch(DRIVE_API, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: APP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

function buildMultipartBody(metadata: Record<string, unknown>, jsonPayload: string, boundary: string): string {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonPayload,
    `--${boundary}--`,
  ].join('\r\n');
}

export async function runGoogleDriveAction(
  op:
    | { mode: 'list'; token: string }
    | { mode: 'upload'; token: string; bundle: WorkspaceBackupBundle; overwriteFileId?: string }
    | { mode: 'download'; token: string; fileId: string }
    | { mode: 'delete'; token: string; fileId: string }
): Promise<{
  files?: DriveBackupFile[];
  uploaded?: DriveBackupFile;
  bundle?: WorkspaceBackupBundle;
}> {
  if (op.mode === 'list') {
    const folderId = await ensureAppFolderId(op.token);
    const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const url = `${DRIVE_API}?q=${q}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,size)&pageSize=25`;
    const res = await driveFetch(url, op.token);
    const data = (await res.json()) as {
      files?: Array<{ id: string; name: string; modifiedTime?: string; size?: string }>;
    };
    return {
      files: (data.files ?? []).map((f) => ({
        id: f.id,
        name: f.name,
        modifiedTime: f.modifiedTime ?? new Date().toISOString(),
        sizeBytes: Number(f.size ?? 0),
      })),
    };
  }

  if (op.mode === 'upload') {
    const folderId = await ensureAppFolderId(op.token);
    const boundary = `lilygpt_${Date.now()}`;
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    const metadata = op.overwriteFileId
      ? { mimeType: 'application/json' }
      : { name: `lilygpt-backup-${stamp}.json`, parents: [folderId], mimeType: 'application/json' };
    const body = buildMultipartBody(metadata, JSON.stringify(op.bundle), boundary);
    const url = op.overwriteFileId
      ? `${DRIVE_UPLOAD_API}/${op.overwriteFileId}?uploadType=multipart&fields=id,name,modifiedTime,size`
      : `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,modifiedTime,size`;
    const res = await driveFetch(url, op.token, {
      method: op.overwriteFileId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    const uploaded = (await res.json()) as { id: string; name: string; modifiedTime?: string; size?: string };
    return {
      uploaded: {
        id: uploaded.id,
        name: uploaded.name,
        modifiedTime: uploaded.modifiedTime ?? new Date().toISOString(),
        sizeBytes: Number(uploaded.size ?? 0),
      },
    };
  }

  if (op.mode === 'download') {
    const res = await driveFetch(`${DRIVE_API}/${op.fileId}?alt=media`, op.token);
    const parsed = await res.json();
    return { bundle: validateWorkspaceBundle(parsed) };
  }

  await driveFetch(`${DRIVE_API}/${op.fileId}`, op.token, { method: 'DELETE' });
  return {};
}

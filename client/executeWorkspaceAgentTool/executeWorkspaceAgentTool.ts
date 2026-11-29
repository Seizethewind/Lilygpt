import type { PendingToolProposal } from '../agentTypes/agentTypes.ts';
import { runGoogleDriveAction } from '../googleDriveService/googleDriveService.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';

const WORKSPACE_READ_TOOLS = new Set(['gmail_scan', 'drive_list', 'drive_read_backup']);
const WORKSPACE_WRITE_TOOLS = new Set(['gmail_send', 'gmail_trash', 'gmail_delete_trash', 'drive_backup', 'drive_delete']);

export function isWorkspaceReadTool(name: string): boolean {
  return WORKSPACE_READ_TOOLS.has(name);
}

export function isWorkspaceWriteTool(name: string): boolean {
  return WORKSPACE_WRITE_TOOLS.has(name);
}

export function buildWorkspaceToolProposal(
  name: string,
  args: Record<string, unknown>
): PendingToolProposal {
  const isGmail = name.startsWith('gmail_');
  let description = `Run ${name}`;
  let previewLines: string[] = [];

  if (name === 'gmail_send') {
    description = `Send Gmail message to ${String(args.to ?? 'recipient')}`;
    previewLines = [
      `To: ${String(args.to ?? '')}`,
      `Subject: ${String(args.subject ?? '(No subject)')}`,
      `Body:\n${String(args.body ?? '')}`,
    ];
  } else if (name === 'gmail_trash') {
    const ids = Array.isArray(args.messageIds) ? args.messageIds.map(String) : [];
    description = `Move ${ids.length} Gmail message(s) to Trash`;
    previewLines = [
      `Message IDs (${ids.length}): ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? '...' : ''}`,
      args.reason ? `Reason: ${String(args.reason)}` : '',
    ].filter(Boolean);
  } else if (name === 'gmail_delete_trash') {
    const ids = Array.isArray(args.messageIds) ? args.messageIds.map(String) : [];
    description = `Permanently delete ${ids.length} Gmail Trash message(s) (irreversible)`;
    previewLines = [
      'Warning: Permanent deletion — messages in Trash cannot be recovered.',
      `Message IDs (${ids.length}): ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? '...' : ''}`,
      args.reason ? `Reason: ${String(args.reason)}` : '',
    ].filter(Boolean);
  } else if (name === 'drive_backup') {
    description = args.overwriteFileId
      ? `Overwrite Drive backup (${String(args.overwriteFileId)})`
      : 'Create new workspace backup in Google Drive Lilygpt folder';
    previewLines = [
      args.overwriteFileId ? `Target File ID: ${String(args.overwriteFileId)}` : 'Target: New timestamped JSON backup in /Lilygpt',
      args.note ? `Note: ${String(args.note)}` : '',
    ].filter(Boolean);
  } else if (name === 'drive_delete') {
    description = `Delete Drive backup ${String(args.fileName ?? args.fileId ?? '')}`.trim();
    previewLines = [
      `File ID: ${String(args.fileId ?? '')}`,
      args.fileName ? `File Name: ${String(args.fileName)}` : '',
    ].filter(Boolean);
  }

  return {
    id: `proposal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    description,
    parametersSchema: JSON.stringify(args),
    code: previewLines.join('\n'),
    sampleArgs: args,
    targetRuntime: isGmail ? 'gmail-action' : 'drive-action',
    status: 'pending',
  };
}

export async function runWorkspaceReadToolClient(
  name: string,
  args: Record<string, unknown>,
  getAccessToken: () => string | null,
  invalidateToken: () => void
): Promise<{ output: Record<string, unknown>; summary: string }> {
  const token = getAccessToken();
  if (!token) {
    throw new Error('Google Workspace sign-in token expired. Re-sign in from Settings > Account.');
  }

  try {
    if (name === 'gmail_scan') {
      const categories = Array.isArray(args.categories) ? args.categories : [];
      const customFilter = typeof args.customFilter === 'string' ? args.customFilter : '';
      const res = await runGoogleGmailAction({
        mode: 'scan',
        token,
        categories: categories as Array<'promotions' | 'old30d' | 'spam' | 'socialUpdates' | 'oldTrash'>,
        customFilter: customFilter || (categories.length === 0 ? 'in:inbox' : ''),
        maxIds: Math.min(100, Math.max(1, Number(args.maxResults ?? 25) || 25)),
      });
      const matchedIds = res.matchedIds ?? [];
      const count = matchedIds.length;
      return {
        output: { matchedCount: count, matchedIds, previews: (res.previews ?? []).slice(0, 15) },
        summary: `Scanned Gmail (${count} match${count === 1 ? '' : 'es'})`,
      };
    }

    if (name === 'drive_list') {
      const res = await runGoogleDriveAction({ mode: 'list', token });
      const files = res.files ?? [];
      return {
        output: { files },
        summary: `Listed ${files.length} Drive backup file(s)`,
      };
    }

    if (name === 'drive_read_backup') {
      const fileId = String(args.fileId ?? '').trim();
      if (!fileId) throw new Error('fileId is required for drive_read_backup.');
      const res = await runGoogleDriveAction({ mode: 'download', token, fileId });
      const b = res.bundle;
      return {
        output: {
          fileId,
          exportedAt: b?.exportedAt ?? null,
          sessionCount: b?.sessions.length ?? 0,
          sessionTitles: (b?.sessions ?? []).slice(0, 10).map((s) => s.title),
          customToolCount: b?.customTools.length ?? 0,
          episodicMemoryCount: b?.episodicExamples.length ?? 0,
        },
        summary: `Inspected Drive backup (${b?.sessions.length ?? 0} session(s))`,
      };
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
      invalidateToken();
      throw new Error('Google access token expired. Sign in again in Settings > Account.');
    }
    throw err;
  }

  throw new Error(`Unsupported read-only workspace tool: ${name}`);
}

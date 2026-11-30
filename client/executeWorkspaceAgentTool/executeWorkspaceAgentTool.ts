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

function formatPreviewLines(args: Record<string, unknown>, ids: string[]): string[] {
  const rawPreviews = Array.isArray(args.previews)
    ? (args.previews as Array<Record<string, unknown>>)
    : [];
  const lines: string[] = [];

  if (typeof args.query === 'string' && args.query.trim()) {
    lines.push(`Query: ${args.query.trim()}`);
  }
  if (typeof args.reason === 'string' && args.reason.trim()) {
    lines.push(`Reason: ${args.reason.trim()}`);
  }

  if (rawPreviews.length > 0) {
    lines.push(`Matched messages (showing ${rawPreviews.length}${typeof args.matchedCount === 'number' ? ` of ${args.matchedCount}` : ''}):`);
    for (const item of rawPreviews.slice(0, 12)) {
      const subject = String(item.subject ?? '(No subject)').trim();
      const sender = String(item.sender ?? item.from ?? 'Unknown sender').trim();
      const date = String(item.date ?? '').trim();
      const snippet = String(item.snippet ?? '').trim();
      lines.push(`• ${subject} — ${sender}${date ? ` (${date})` : ''}`);
      if (snippet) lines.push(`  ${snippet.slice(0, 140)}`);
    }
  } else if (ids.length > 0) {
    lines.push(`Message IDs (${ids.length}): ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? '...' : ''}`);
  }

  return lines;
}

export function buildWorkspaceToolProposal(
  name: string,
  args: Record<string, unknown>
): PendingToolProposal {
  const isGmail = name.startsWith('gmail_');
  let description = `Run ${name}`;
  let previewLines: string[] = [];
  const ids = Array.isArray(args.messageIds) ? args.messageIds.map(String).filter(Boolean) : [];
  const totalCount = typeof args.matchedCount === 'number' ? args.matchedCount : ids.length;

  if (name === 'gmail_send') {
    description = `Send Gmail message to ${String(args.to ?? 'recipient')}`;
    previewLines = [
      `To: ${String(args.to ?? '')}`,
      `Subject: ${String(args.subject ?? '(No subject)')}`,
      `Body:\n${String(args.body ?? '')}`,
    ];
  } else if (name === 'gmail_trash') {
    description = totalCount > 0 ? `Move ${totalCount} Gmail message(s) to Trash` : 'Move matching Gmail messages to Trash';
    previewLines = formatPreviewLines(args, ids);
  } else if (name === 'gmail_delete_trash') {
    description =
      totalCount > 0
        ? `Permanently delete ${totalCount} Gmail Trash message(s) (irreversible)`
        : 'Permanently delete matching Gmail Trash messages (irreversible)';
    previewLines = [
      'Warning: Permanent deletion — messages in Trash cannot be recovered.',
      ...formatPreviewLines(args, ids),
    ];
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

export function enrichLocalGmailProposalArgs(
  name: string,
  args: Record<string, unknown>,
  previewCache: Map<string, Record<string, unknown>>
): Record<string, unknown> {
  if (name !== 'gmail_trash' && name !== 'gmail_delete_trash') return args;
  const enriched = { ...args };
  const ids = Array.isArray(enriched.messageIds) ? enriched.messageIds.map(String) : [];
  const previews = ids.map((id) => previewCache.get(id)).filter((p): p is Record<string, unknown> => Boolean(p));
  if (previews.length > 0) enriched.previews = previews.slice(0, 12);
  return enriched;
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
        maxIds: Math.min(100, Math.max(1, Number(args.maxResults ?? 40) || 40)),
      });
      const matchedIds = res.matchedIds ?? [];
      const count = matchedIds.length;
      const previews = (res.previews ?? []).slice(0, 20);
      const previewLines = previews
        .map((p, i) => `#${i + 1} [${p.id}] ${p.subject} | ${p.sender} | ${p.date} | ${p.snippet.slice(0, 80)}`)
        .join('\n');
      return {
        output: {
          matchedCount: count,
          matchedIds,
          query: customFilter || categories.join(', '),
          previews,
        },
        summary: previewLines
          ? `Scanned Gmail (${count} match${count === 1 ? '' : 'es'}):\n${previewLines}`
          : `Scanned Gmail (${count} match${count === 1 ? '' : 'es'})`,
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

import type { PendingToolProposal } from '../agentTypes/agentTypes.ts';
import { buildWorkspaceProposalData } from '../formatWorkspaceProposalPreview/formatWorkspaceProposalPreview.ts';
import { listCalendarEvents, listGoogleTasks } from '../googleCalendarTasksService/googleCalendarTasksService.ts';
import { readDriveFileContent, searchDriveFiles } from '../googleDriveReadService/googleDriveReadService.ts';
import { runGoogleDriveAction } from '../googleDriveService/googleDriveService.ts';
import { readGmailMessageOrThread } from '../googleGmailActions/googleGmailActions.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';

const WORKSPACE_READ_TOOLS = new Set([
  'gmail_scan',
  'gmail_read',
  'drive_list',
  'drive_read_backup',
  'drive_search',
  'drive_read_file',
  'calendar_list',
  'tasks_list',
]);
const WORKSPACE_WRITE_TOOLS = new Set([
  'gmail_send',
  'gmail_reply',
  'gmail_draft',
  'gmail_archive',
  'gmail_trash',
  'gmail_delete_trash',
  'drive_backup',
  'drive_delete',
  'calendar_create',
  'calendar_update',
  'tasks_create',
  'tasks_complete',
]);

export function isWorkspaceReadTool(name: string): boolean {
  return WORKSPACE_READ_TOOLS.has(name);
}

export function isWorkspaceWriteTool(name: string): boolean {
  return WORKSPACE_WRITE_TOOLS.has(name);
}

export function buildWorkspaceToolProposal(name: string, args: Record<string, unknown>): PendingToolProposal {
  return buildWorkspaceProposalData(name, args);
}

export function enrichLocalGmailProposalArgs(
  name: string,
  args: Record<string, unknown>,
  previewCache: Map<string, Record<string, unknown>>
): Record<string, unknown> {
  if (name !== 'gmail_trash' && name !== 'gmail_delete_trash' && name !== 'gmail_archive') return args;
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
      const previews = res.previews ?? [];
      return {
        output: { matchedCount: matchedIds.length, matchedIds, query: customFilter || categories.join(', '), previews },
        summary: `Scanned Gmail (${matchedIds.length} match${matchedIds.length === 1 ? '' : 'es'})`,
      };
    }

    if (name === 'gmail_read') {
      const res = await readGmailMessageOrThread({
        token,
        messageId: typeof args.messageId === 'string' ? args.messageId : undefined,
        threadId: typeof args.threadId === 'string' ? args.threadId : undefined,
      });
      return { output: res, summary: `Read ${res.messages.length} Gmail message(s)` };
    }

    if (name === 'drive_list') {
      const res = await runGoogleDriveAction({ mode: 'list', token });
      const files = res.files ?? [];
      return { output: { files }, summary: `Listed ${files.length} Drive backup file(s)` };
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

    if (name === 'drive_search') {
      const files = await searchDriveFiles({
        token,
        query: typeof args.query === 'string' ? args.query : '',
        maxResults: typeof args.maxResults === 'number' ? args.maxResults : 12,
      });
      return { output: { files }, summary: `Found ${files.length} Drive file(s)` };
    }

    if (name === 'drive_read_file') {
      const fileId = String(args.fileId ?? '').trim();
      if (!fileId) throw new Error('fileId is required for drive_read_file.');
      const file = await readDriveFileContent({ token, fileId });
      return { output: file, summary: `Read Drive file "${file.name}"` };
    }

    if (name === 'calendar_list') {
      const events = await listCalendarEvents({
        token,
        timeMin: typeof args.timeMin === 'string' ? args.timeMin : undefined,
        timeMax: typeof args.timeMax === 'string' ? args.timeMax : undefined,
        maxResults: typeof args.maxResults === 'number' ? args.maxResults : 20,
        query: typeof args.query === 'string' ? args.query : undefined,
      });
      return { output: { events }, summary: `Loaded ${events.length} calendar event(s)` };
    }

    if (name === 'tasks_list') {
      const tasks = await listGoogleTasks({
        token,
        showCompleted: Boolean(args.showCompleted),
        maxResults: typeof args.maxResults === 'number' ? args.maxResults : 30,
      });
      return { output: { tasks }, summary: `Loaded ${tasks.length} task(s)` };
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

import type { ServerWorkspaceProposal } from '../serverTypes/serverTypes.ts';

export function resolveProposalRuntime(toolName: string): ServerWorkspaceProposal['targetRuntime'] {
  if (toolName.startsWith('gmail_')) return 'gmail-action';
  if (toolName.startsWith('calendar_')) return 'calendar-action';
  if (toolName.startsWith('tasks_')) return 'tasks-action';
  if (toolName === 'telegram_send') return 'telegram-action';
  return 'drive-action';
}

export function describeWorkspaceProposal(toolName: string, args: Record<string, unknown>): string {
  const count =
    typeof args.matchedCount === 'number'
      ? args.matchedCount
      : Array.isArray(args.messageIds)
        ? args.messageIds.length
        : 0;

  if (toolName === 'gmail_send') return `Send email to ${String(args.to ?? 'recipient')} — "${String(args.subject ?? '(No subject)')}"`;
  if (toolName === 'gmail_reply') return `Reply to ${String(args.to ?? 'thread')} — "${String(args.subject ?? '(No subject)')}"`;
  if (toolName === 'gmail_draft') return `Save Gmail draft to ${String(args.to ?? 'recipient')} — "${String(args.subject ?? '(No subject)')}"`;
  if (toolName === 'gmail_archive') return count > 0 ? `Archive ${count} Gmail message(s)` : 'Archive matching Gmail messages';
  if (toolName === 'gmail_trash') return count > 0 ? `Move ${count} Gmail message(s) to Trash` : 'Move matching Gmail messages to Trash';
  if (toolName === 'gmail_delete_trash') {
    return count > 0
      ? `Permanently delete ${count} Gmail Trash message(s) (irreversible)`
      : 'Permanently delete matching Gmail Trash messages (irreversible)';
  }
  if (toolName === 'calendar_create') return `Create Calendar event "${String(args.summary ?? 'Event')}"`;
  if (toolName === 'calendar_update') return `Update Calendar event "${String(args.summary ?? args.eventId ?? 'Event')}"`;
  if (toolName === 'tasks_create') return `Create Google Task "${String(args.title ?? 'Task')}"`;
  if (toolName === 'tasks_complete') return `Complete Google Task "${String(args.title ?? args.taskId ?? 'Task')}"`;
  if (toolName === 'telegram_send') return `Send Telegram ${String(args.kind ?? 'Notice')}: "${String(args.title ?? 'Message')}"`;
  if (toolName === 'drive_backup') {
    return args.overwriteFileId
      ? `Overwrite Google Drive backup (${String(args.overwriteFileId)})`
      : 'Save new workspace backup to Google Drive Lilygpt folder';
  }
  return `Delete Google Drive backup ${String(args.fileName ?? args.fileId ?? '')}`.trim();
}

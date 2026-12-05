import type { PendingToolProposal, ToolExecutionRuntime } from '../agentTypes/agentTypes.ts';

function formatMessagePreviewLines(args: Record<string, unknown>, ids: string[]): string[] {
  const rawPreviews = Array.isArray(args.previews)
    ? (args.previews as Array<Record<string, unknown>>)
    : [];
  const lines: string[] = [];

  if (typeof args.query === 'string' && args.query.trim()) lines.push(`Query: ${args.query.trim()}`);
  if (typeof args.reason === 'string' && args.reason.trim()) lines.push(`Reason: ${args.reason.trim()}`);

  if (rawPreviews.length > 0) {
    const total = typeof args.matchedCount === 'number' ? ` of ${args.matchedCount}` : '';
    lines.push(`Matched messages (showing ${rawPreviews.length}${total}):`);
    for (const item of rawPreviews.slice(0, 12)) {
      const subject = String(item.subject ?? '(No subject)').trim();
      const sender = String(item.sender ?? item.from ?? 'Unknown sender').trim();
      const date = String(item.date ?? '').trim();
      lines.push(`• ${subject} — ${sender}${date ? ` (${date})` : ''}`);
    }
  } else if (ids.length > 0) {
    lines.push(`Message IDs (${ids.length}): ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? '...' : ''}`);
  }
  return lines;
}

function resolveRuntime(name: string): ToolExecutionRuntime {
  if (name === 'mcp_tool_call') return 'mcp-action';
  if (name === 'telegram_send') return 'telegram-action';
  if (name.startsWith('gmail_')) return 'gmail-action';
  if (name.startsWith('calendar_')) return 'calendar-action';
  if (name.startsWith('tasks_')) return 'tasks-action';
  return 'drive-action';
}

export function buildWorkspaceProposalData(
  name: string,
  args: Record<string, unknown>
): PendingToolProposal {
  let description = `Run ${name}`;
  let previewLines: string[] = [];
  const ids = Array.isArray(args.messageIds) ? args.messageIds.map(String).filter(Boolean) : [];
  const totalCount = typeof args.matchedCount === 'number' ? args.matchedCount : ids.length;

  if (name === 'gmail_send' || name === 'gmail_reply' || name === 'gmail_draft') {
    const action = name === 'gmail_send' ? 'Send Gmail' : name === 'gmail_reply' ? 'Reply to thread' : 'Save Gmail draft';
    description = `${action}${args.to ? ` (${String(args.to)})` : ''}`;
    previewLines = [
      `To: ${String(args.to ?? '')}`,
      `Subject: ${String(args.subject ?? '(No subject)')}`,
      args.threadId ? `Thread ID: ${String(args.threadId)}` : '',
      `Body:\n${String(args.body ?? '')}`,
    ].filter(Boolean);
  } else if (name === 'gmail_archive') {
    description = `Archive ${totalCount || 'selected'} Gmail message(s)${args.markRead ? ' & mark read' : ''}`;
    previewLines = formatMessagePreviewLines(args, ids);
  } else if (name === 'gmail_trash') {
    description = totalCount > 0 ? `Move ${totalCount} Gmail message(s) to Trash` : 'Move matching Gmail messages to Trash';
    previewLines = formatMessagePreviewLines(args, ids);
  } else if (name === 'gmail_delete_trash') {
    description = totalCount > 0 ? `Permanently delete ${totalCount} Trash message(s)` : 'Permanently delete Trash messages';
    previewLines = ['Warning: Permanent deletion — cannot be recovered.', ...formatMessagePreviewLines(args, ids)];
  } else if (name === 'calendar_create' || name === 'calendar_update') {
    description = name === 'calendar_create'
      ? `Create event "${String(args.summary ?? 'Event')}"`
      : `Update event ${String(args.summary ?? args.eventId ?? '')}`.trim();
    previewLines = [
      args.summary ? `Title: ${String(args.summary)}` : '',
      args.startIso ? `Start: ${String(args.startIso)}` : '',
      args.endIso ? `End: ${String(args.endIso)}` : '',
      args.location ? `Location: ${String(args.location)}` : '',
      args.description ? `Notes: ${String(args.description)}` : '',
    ].filter(Boolean);
  } else if (name === 'tasks_create' || name === 'tasks_complete') {
    description = name === 'tasks_create'
      ? `Create task "${String(args.title ?? 'Task')}"`
      : `Mark task ${args.completed === false ? 'open' : 'complete'}`;
    previewLines = [
      args.title ? `Title: ${String(args.title)}` : `Task ID: ${String(args.taskId ?? '')}`,
      args.dueIso ? `Due: ${String(args.dueIso)}` : '',
      args.notes ? `Notes: ${String(args.notes)}` : '',
    ].filter(Boolean);
  } else if (name === 'drive_backup') {
    description = args.overwriteFileId ? `Overwrite Drive backup (${String(args.overwriteFileId)})` : 'Create Drive backup in /Lilygpt';
    previewLines = [args.overwriteFileId ? `Target: ${String(args.overwriteFileId)}` : 'Target: New backup in /Lilygpt'];
  } else if (name === 'drive_delete') {
    description = `Delete Drive backup ${String(args.fileName ?? args.fileId ?? '')}`.trim();
    previewLines = [`File ID: ${String(args.fileId ?? '')}`];
  } else if (name === 'telegram_send') {
    const kind = String(args.kind ?? 'Notice');
    const title = String(args.title ?? 'Lilygpt Update');
    const detail = String(args.detail ?? args.message ?? '');
    const bullets = Array.isArray(args.bullets) ? args.bullets.map(String).filter(Boolean) : [];
    description = `Telegram ${kind} · "${title}"`;
    previewLines = [
      args.pairedLabel ? `Recipient: ${String(args.pairedLabel)}` : '',
      args.botUsername ? `Bot: @${String(args.botUsername).replace(/^@/, '')}` : '',
      `Kind: ${kind}`,
      `Title: ${title}`,
      `Message:\n${detail}`,
      ...(bullets.length > 0 ? [`Bullets:\n${bullets.map((b) => `• ${b}`).join('\n')}`] : []),
    ].filter(Boolean);
  } else if (name === 'mcp_tool_call') {
    const serverLabel = String(args.serverLabel ?? 'External MCP');
    const toolName = String(args.toolName ?? 'tool');
    description = `MCP (${serverLabel}) · ${toolName}`;
    previewLines = [
      `Server: ${serverLabel}`,
      `Tool: ${toolName}`,
      `Arguments:\n${JSON.stringify(args.arguments ?? {}, null, 2)}`,
    ];
  }

  return {
    id: `proposal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    description,
    parametersSchema: JSON.stringify(args),
    code: previewLines.join('\n'),
    sampleArgs: args,
    targetRuntime: resolveRuntime(name),
    status: 'pending',
  };
}

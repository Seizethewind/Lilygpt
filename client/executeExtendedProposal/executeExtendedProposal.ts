import type { PendingToolProposal } from '../agentTypes/agentTypes.ts';
import {
  completeGoogleTask,
  createCalendarEvent,
  createGoogleTask,
  updateCalendarEvent,
} from '../googleCalendarTasksService/googleCalendarTasksService.ts';
import {
  archiveGmailMessages,
  replyGmailMessage,
  saveGmailDraft,
} from '../googleGmailActions/googleGmailActions.ts';

export async function executeExtendedProposal(
  proposal: PendingToolProposal,
  token: string
): Promise<string | null> {
  const args = proposal.sampleArgs;

  if (proposal.name === 'gmail_reply') {
    const res = await replyGmailMessage({
      token,
      threadId: String(args.threadId ?? ''),
      to: String(args.to ?? ''),
      subject: String(args.subject ?? '(No subject)'),
      body: String(args.body ?? ''),
      inReplyTo: typeof args.inReplyTo === 'string' ? args.inReplyTo : undefined,
    });
    return `[Gmail Reply Sent]\nMessage ID: ${res.id}\nThread ID: ${res.threadId}\nTo: ${String(args.to ?? '')}`;
  }

  if (proposal.name === 'gmail_draft') {
    const res = await saveGmailDraft({
      token,
      to: String(args.to ?? ''),
      subject: String(args.subject ?? '(No subject)'),
      body: String(args.body ?? ''),
      threadId: typeof args.threadId === 'string' ? args.threadId : undefined,
    });
    return `[Gmail Draft Saved]\nDraft ID: ${res.draftId}\nTo: ${String(args.to ?? '') || '(Unassigned)'}`;
  }

  if (proposal.name === 'gmail_archive') {
    const ids = Array.isArray(args.messageIds) ? args.messageIds.map(String).filter(Boolean) : [];
    const res = await archiveGmailMessages({ token, messageIds: ids, markRead: Boolean(args.markRead) });
    return `[Gmail Archived]\nArchived ${res.archivedCount} message(s) out of Inbox.`;
  }

  if (proposal.name === 'calendar_create') {
    const ev = await createCalendarEvent({
      token,
      summary: String(args.summary ?? 'Untitled Event'),
      startIso: String(args.startIso ?? new Date().toISOString()),
      endIso: typeof args.endIso === 'string' ? args.endIso : undefined,
      description: typeof args.description === 'string' ? args.description : undefined,
      location: typeof args.location === 'string' ? args.location : undefined,
    });
    return `[Calendar Event Created]\n${ev.summary}\nWhen: ${ev.start}${ev.htmlLink ? `\nLink: ${ev.htmlLink}` : ''}`;
  }

  if (proposal.name === 'calendar_update') {
    const ev = await updateCalendarEvent({
      token,
      eventId: String(args.eventId ?? ''),
      summary: typeof args.summary === 'string' ? args.summary : undefined,
      startIso: typeof args.startIso === 'string' ? args.startIso : undefined,
      endIso: typeof args.endIso === 'string' ? args.endIso : undefined,
      description: typeof args.description === 'string' ? args.description : undefined,
      location: typeof args.location === 'string' ? args.location : undefined,
    });
    return `[Calendar Event Updated]\n${ev.summary}\nWhen: ${ev.start}`;
  }

  if (proposal.name === 'tasks_create') {
    const task = await createGoogleTask({
      token,
      title: String(args.title ?? 'Untitled Task'),
      notes: typeof args.notes === 'string' ? args.notes : undefined,
      dueIso: typeof args.dueIso === 'string' ? args.dueIso : undefined,
    });
    return `[Google Task Created]\n${task.title}${task.due ? `\nDue: ${task.due.slice(0, 10)}` : ''}`;
  }

  if (proposal.name === 'tasks_complete') {
    const task = await completeGoogleTask({
      token,
      taskId: String(args.taskId ?? ''),
      completed: args.completed !== false,
    });
    return `[Google Task Updated]\n${task.title}\nStatus: ${task.status}`;
  }

  return null;
}

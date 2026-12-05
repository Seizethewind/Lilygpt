import { FunctionDeclaration, Type } from '@google/genai';

export function declareExtendedWorkspaceTools(): FunctionDeclaration[] {
  return [
    {
      name: 'fetch_webpage',
      description: 'Read-only: fetches and extracts readable text from a public http:// or https:// webpage URL.',
      parameters: {
        type: Type.OBJECT,
        properties: { url: { type: Type.STRING, description: 'Full public webpage URL.' } },
        required: ['url'],
      },
    },
    {
      name: 'gmail_read',
      description: 'Read-only: reads the full decoded body and headers of a Gmail message or conversation thread.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          messageId: { type: Type.STRING, description: 'Gmail message ID from gmail_scan.' },
          threadId: { type: Type.STRING, description: 'Optional Gmail thread ID to read recent thread messages.' },
        },
      },
    },
    {
      name: 'gmail_reply',
      description: 'Mutating (requires user approval card): replies inside an existing Gmail thread.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          to: { type: Type.STRING, description: 'Recipient email address.' },
          subject: { type: Type.STRING, description: 'Reply subject (e.g. Re: ...).' },
          body: { type: Type.STRING, description: 'Plain text reply body.' },
          threadId: { type: Type.STRING, description: 'Existing Gmail threadId.' },
          inReplyTo: { type: Type.STRING, description: 'Optional Message-ID header of the message being replied to.' },
        },
        required: ['to', 'subject', 'body', 'threadId'],
      },
    },
    {
      name: 'gmail_draft',
      description: 'Mutating (requires user approval card): saves a Gmail draft without sending it yet.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          to: { type: Type.STRING, description: 'Recipient email address.' },
          subject: { type: Type.STRING, description: 'Draft subject line.' },
          body: { type: Type.STRING, description: 'Plain text draft body.' },
          threadId: { type: Type.STRING, description: 'Optional threadId to attach draft to.' },
        },
        required: ['to', 'subject', 'body'],
      },
    },
    {
      name: 'gmail_archive',
      description: 'Mutating (requires user approval card): archives Gmail messages (removes INBOX label, optionally marks read).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          messageIds: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Message IDs to archive.' },
          query: { type: Type.STRING, description: 'Optional Gmail query (e.g. "category:promotions is:read").' },
          markRead: { type: Type.BOOLEAN, description: 'Also remove UNREAD label.' },
        },
      },
    },
    {
      name: 'drive_search',
      description: 'Read-only: searches files across the user Google Drive by name or text.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Search keywords (empty lists recent Drive files).' },
          maxResults: { type: Type.NUMBER, description: 'Maximum results (default 15, max 25).' },
        },
      },
    },
    {
      name: 'drive_read_file',
      description: 'Read-only: reads text from a Google Doc, Sheet, Slide, or text file in Drive by fileId.',
      parameters: {
        type: Type.OBJECT,
        properties: { fileId: { type: Type.STRING, description: 'Google Drive file ID.' } },
        required: ['fileId'],
      },
    },
    {
      name: 'calendar_list',
      description: 'Read-only: lists upcoming Google Calendar events within an ISO time window.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          timeMin: { type: Type.STRING, description: 'ISO 8601 start timestamp (defaults to now).' },
          timeMax: { type: Type.STRING, description: 'ISO 8601 end timestamp (defaults to +7 days).' },
          q: { type: Type.STRING, description: 'Optional search filter.' },
        },
      },
    },
    {
      name: 'calendar_create',
      description: 'Mutating (requires user approval card): creates a new Google Calendar event.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING, description: 'Event title.' },
          startIso: { type: Type.STRING, description: 'Start ISO 8601 datetime with timezone.' },
          endIso: { type: Type.STRING, description: 'End ISO 8601 datetime with timezone.' },
          location: { type: Type.STRING, description: 'Optional location or meet link.' },
          description: { type: Type.STRING, description: 'Optional notes.' },
        },
        required: ['summary', 'startIso', 'endIso'],
      },
    },
    {
      name: 'calendar_update',
      description: 'Mutating (requires user approval card): updates or reschedules an existing Google Calendar event.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          eventId: { type: Type.STRING, description: 'Calendar event ID from calendar_list.' },
          summary: { type: Type.STRING, description: 'Updated title.' },
          startIso: { type: Type.STRING, description: 'Updated start ISO datetime.' },
          endIso: { type: Type.STRING, description: 'Updated end ISO datetime.' },
        },
        required: ['eventId'],
      },
    },
    {
      name: 'tasks_list',
      description: 'Read-only: lists the user Google Tasks to-do items.',
      parameters: {
        type: Type.OBJECT,
        properties: { showCompleted: { type: Type.BOOLEAN, description: 'Include completed tasks.' } },
      },
    },
    {
      name: 'tasks_create',
      description: 'Mutating (requires user approval card): creates a Google Task item.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Task title.' },
          notes: { type: Type.STRING, description: 'Optional task notes.' },
          dueIso: { type: Type.STRING, description: 'Optional RFC3339 due date.' },
        },
        required: ['title'],
      },
    },
    {
      name: 'tasks_complete',
      description: 'Mutating (requires user approval card): marks a Google Task as completed.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          taskId: { type: Type.STRING, description: 'Google Task ID from tasks_list.' },
          title: { type: Type.STRING, description: 'Task title for confirmation clarity.' },
        },
        required: ['taskId'],
      },
    },
    {
      name: 'telegram_status',
      description: 'Read-only: checks live Telegram notification bot configuration and pairing status for the signed-in user.',
      parameters: { type: Type.OBJECT, properties: {} },
    },
    {
      name: 'telegram_send',
      description: 'Mutating (requires user approval card): prepares a Telegram message or alert to send to the paired Telegram chat.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Short notification heading.' },
          detail: { type: Type.STRING, description: 'Main Telegram message text.' },
          kind: { type: Type.STRING, description: 'Notice, Complete, or Failed (default Notice).' },
          bullets: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Optional short bullet lines (up to 8).' },
        },
        required: ['title', 'detail'],
      },
    },
  ];
}

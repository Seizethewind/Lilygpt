import { FunctionDeclaration, Type } from '@google/genai';
import { declareExtendedWorkspaceTools } from '../declareExtendedWorkspaceTools/declareExtendedWorkspaceTools.ts';

export function declareAgentTools(): FunctionDeclaration[] {
  return [
    {
      name: 'evaluateMath',
      description: 'Safely evaluates an arithmetic expression (+, -, *, /, %, ^, parentheses) and returns the exact result.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          expression: { type: Type.STRING, description: 'Math expression, e.g. "(142.5 * 1.08) / 3".' },
        },
        required: ['expression'],
      },
    },
    {
      name: 'searchSessionDocuments',
      description: 'Searches attached session text documents and returns matching excerpts with line numbers.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Keyword or short phrase to search inside attached documents.' },
        },
        required: ['query'],
      },
    },
    {
      name: 'structureChecklist',
      description: 'Formats a list of action items into a clean structured checklist summary.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Short title for the checklist.' },
          items: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Ordered action items.' },
        },
        required: ['title', 'items'],
      },
    },
    {
      name: 'gmail_scan',
      description:
        'Read-only: scans Gmail by category (promotions, old30d, spam, socialUpdates, oldTrash) or custom Gmail query (e.g. "older_than:30d -in:trash" or "in:trash older_than:30d"). Returns matchedIds, totalMatched, query, and detailed previews (id, from, subject, date, snippet).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          categories: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Optional categories: promotions, old30d, spam, socialUpdates, oldTrash.',
          },
          customFilter: {
            type: Type.STRING,
            description: 'Optional Gmail search query, e.g. "from:github.com", "older_than:30d", "in:trash older_than:30d", or "in:trash".',
          },
          maxResults: { type: Type.NUMBER, description: 'Maximum matched IDs to return (default 40, max 100).' },
        },
      },
    },
    {
      name: 'gmail_send',
      description: 'Mutating (requires user approval card): prepares an email to send via Gmail.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          to: { type: Type.STRING, description: 'Recipient email address.' },
          subject: { type: Type.STRING, description: 'Email subject line.' },
          body: { type: Type.STRING, description: 'Plain text email body.' },
        },
        required: ['to', 'subject', 'body'],
      },
    },
    {
      name: 'gmail_trash',
      description:
        'Destructive (requires user approval card): proposes moving active Gmail messages (such as mail older than 30 days) to Trash. Pass messageIds and/or a Gmail query like "older_than:30d -in:trash".',
      parameters: {
        type: Type.OBJECT,
        properties: {
          messageIds: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Optional Gmail message IDs to move to Trash.' },
          query: { type: Type.STRING, description: 'Optional Gmail query, e.g. "older_than:30d -in:trash", to trash all matching messages.' },
          reason: { type: Type.STRING, description: 'Short reason for moving these messages to Trash.' },
        },
      },
    },
    {
      name: 'gmail_delete_trash',
      description:
        'Irreversible (requires user approval card): permanently deletes Gmail Trash messages with no recovery. Always target Trash (e.g. query "in:trash older_than:30d") and pass messageIds and/or query.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          messageIds: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Optional Gmail Trash message IDs to permanently delete.' },
          query: { type: Type.STRING, description: 'Optional Gmail Trash query, e.g. "in:trash older_than:30d".' },
          reason: { type: Type.STRING, description: 'Short reason, e.g. "Delete Trash messages older than 30 days".' },
        },
      },
    },
    {
      name: 'drive_list',
      description: 'Read-only: lists workspace backup files stored in the user Google Drive Lilygpt folder.',
      parameters: { type: Type.OBJECT, properties: {} },
    },
    {
      name: 'drive_read_backup',
      description: 'Read-only: downloads and summarizes a backup file from the Google Drive Lilygpt folder by fileId.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          fileId: { type: Type.STRING, description: 'Google Drive file ID from drive_list.' },
        },
        required: ['fileId'],
      },
    },
    {
      name: 'drive_backup',
      description: 'Mutating (requires user approval card): proposes saving or overwriting a workspace backup in Google Drive.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          overwriteFileId: { type: Type.STRING, description: 'Optional existing Drive file ID to overwrite.' },
          note: { type: Type.STRING, description: 'Short description of why this backup is proposed.' },
        },
      },
    },
    {
      name: 'drive_delete',
      description: 'Destructive (requires user approval card): proposes deleting a backup file from Google Drive.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          fileId: { type: Type.STRING, description: 'Google Drive file ID to delete.' },
          fileName: { type: Type.STRING, description: 'Optional file name for user clarity.' },
        },
        required: ['fileId'],
      },
    },
    ...declareExtendedWorkspaceTools(),
  ];
}

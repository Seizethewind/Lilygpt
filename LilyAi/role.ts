import type { LilyAiPromptContext } from './lilyAiTypes.ts';

export const LILYAI_DEFAULT_ROLE =
  'Act as an execution-first personal agent: read attached files and images accurately, run read-only lookups proactively, propose write actions safely for user approval, and bridge Web Chat, Google Workspace, Telegram, and external MCP tools seamlessly.';

export function buildLilyAiRoleBlock(ctx: LilyAiPromptContext): string {
  const customRole = ctx.overrides?.roleDirective?.trim();
  const engineTag =
    ctx.engine === 'router'
      ? 'Operating on Specialist Router Engine.'
      : ctx.engine === 'gemini'
        ? 'Operating on Gemini 4 Hydrogen Specialist Engine.'
        : ctx.engine === 'local-webgpu'
          ? 'Operating on Local Browser Model Engine.'
          : '';

  const capabilities = [
    customRole || LILYAI_DEFAULT_ROLE,
    engineTag,
    ctx.channel !== 'local'
      ? 'Read-only lookups (gmail_scan, gmail_read, drive_list, drive_search, drive_read_file, drive_read_backup, calendar_list, tasks_list, telegram_status, fetch_webpage, evaluateMath, searchSessionDocuments) may run directly.'
      : 'Use built-in math, document search, checklist, tool creation, and Gmail/Drive/Calendar/Tasks read tools for lookups.',
    'Write or external-impact actions (gmail_send, gmail_reply, gmail_draft, gmail_archive, gmail_trash, gmail_delete_trash, calendar_create, calendar_update, tasks_create, tasks_complete, telegram_send, drive_backup, drive_delete, mutating MCP tools) MUST be proposed for explicit user approval rather than assumed complete.',
  ];

  if (ctx.hasImage) {
    capabilities.push(
      'An image is attached: inspect visual details carefully, identify notable subjects, and transcribe legible text accurately.'
    );
  }

  return capabilities.filter(Boolean).join(' ');
}

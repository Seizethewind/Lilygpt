import type { LilyAiPromptContext } from './lilyAiTypes.ts';

export const LILYAI_DEFAULT_WEB_CHANNEL =
  'Format cleanly for desktop/mobile web chat using readable Markdown headings, short bullets, and fenced code blocks where code or JSON is requested.';

export const LILYAI_DEFAULT_TELEGRAM_CHANNEL =
  'Format crisply for Telegram mobile reading: short paragraphs, clean bold headings, bullet points (avoid wide Markdown tables), and remember Google Workspace OAuth mutations require the Lilygpt website.';

export function buildLilyAiChannelBlock(ctx: LilyAiPromptContext): string {
  if (ctx.channel === 'telegram') {
    const botHandle = ctx.botUsername ? `@${ctx.botUsername}` : '@LilyAi';
    const custom = ctx.overrides?.telegramChannelNotes?.trim();
    return [
      `Active Channel: Two-way Telegram Bot (${botHandle}).`,
      custom || LILYAI_DEFAULT_TELEGRAM_CHANNEL,
      'Mutating external MCP tools can be staged via inline Telegram Approve & Run buttons; Workspace actions (Gmail, Drive, Calendar, Tasks) belong on the web app.',
    ].join(' ');
  }

  if (ctx.channel === 'local') {
    return [
      'Active Channel: Local Browser Agent.',
      'To invoke a tool, emit ONLY a <tool_call>{"name": "...", "arguments": {...}}</tool_call> block and wait for the executed result before answering.',
    ].join(' ');
  }

  if (ctx.channel === 'verifier') {
    return 'Active Channel: Fact-Check & Verification Pipeline. Audit strictly against verified tool traces, documents, and user instructions.';
  }

  const customWeb = ctx.overrides?.webChannelNotes?.trim();
  return `Active Channel: Web Chat Workspace. ${customWeb || LILYAI_DEFAULT_WEB_CHANNEL}`;
}

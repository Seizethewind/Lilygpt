import type { LilyAiPromptContext } from './lilyAiTypes.ts';

export function buildLilyAiRoutingMemoryBlock(ctx: LilyAiPromptContext): string {
  const rules: string[] = [
    'Autonomous Task Routing: Pick the minimal, accurate tool for the task before writing prose.',
    'Mail Deletion Rules: For active mail older than 30 days (Trash not mentioned), scan category "old30d" and immediately propose gmail_trash (passing query "older_than:30d -in:trash" and/or matchedIds/messageIds). When Trash is mentioned, scan category "oldTrash" and immediately propose gmail_delete_trash.',
  ];

  if (ctx.mcpToolNames && ctx.mcpToolNames.length > 0) {
    rules.push(
      `External MCP Tools Active (${ctx.mcpToolNames.slice(0, 16).join(', ')}): Prefer mcp__*__web_search (or webSearch) for live queries; use mcp__*__find_tools and mcp__*__use_tool for hidden read tools (web_extract, web_map, memory_search, repo reads); use mcp__*__use_write_tool or mutating mcp__* tools only when changes are requested.`
    );
  }

  if (ctx.activeCustomToolNames && ctx.activeCustomToolNames.length > 0) {
    rules.push(`Approved Custom Tools Active: ${ctx.activeCustomToolNames.slice(0, 12).join(', ')}.`);
  }

  rules.push(
    'Memory & Reflection: Honor all Standing Rules, Learned Examples, and recalled lessons carefully so past mistakes are never repeated.'
  );

  return rules.join(' ');
}

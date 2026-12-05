import { declareAgentTools } from '../declareAgentTools/declareAgentTools.ts';
import type { ServerAttachedDocument, ServerChatMessage } from '../serverTypes/serverTypes.ts';

function toLowerSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toLowerSchema);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    out[k] = k === 'type' && typeof v === 'string' ? v.toLowerCase() : toLowerSchema(v);
  }
  return out;
}

export function buildRouterTools(webSearchEnabled: boolean, extraRouterTools: Array<Record<string, unknown>> = []) {
  const baseTools = declareAgentTools().map((fn) => ({
    type: 'function',
    function: {
      name: fn.name,
      description: fn.description,
      parameters: toLowerSchema(fn.parameters),
    },
  }));
  const merged = [...baseTools, ...extraRouterTools];
  if (!webSearchEnabled) return merged;
  return [
    ...merged,
    {
      type: 'function',
      function: {
        name: 'webSearch',
        description: 'Search the live web for current information and cited sources.',
        parameters: {
          type: 'object',
          properties: { query: { type: 'string', description: 'Web search query.' } },
          required: ['query'],
        },
      },
    },
  ];
}

export function buildRouterMessages(
  messages: ServerChatMessage[],
  documents: ServerAttachedDocument[],
  webSearchEnabled: boolean,
  memoryContext?: string,
  mcpToolNames: string[] = []
): Array<Record<string, unknown>> {
  const mcpHint = mcpToolNames.length > 0
    ? `External MCP tools are active (${mcpToolNames.slice(0, 16).join(', ')}). Use mcp__*__web_search (or webSearch) for live web queries; use mcp__*__find_tools and mcp__*__use_tool for hidden read-only tools (web_extract, web_map, memory_search, repo reads); use mcp__*__use_write_tool or mutating mcp__* tools only when changes are requested.`
    : '';
  const systemText = [
    'You are Lilygpt (Specialist Router Engine), a calm, precise assistant.',
    webSearchEnabled
      ? 'Web search is enabled. Use webSearch or an active MCP web_search tool for current facts and cite source URLs.'
      : 'Use attached documents, active MCP tools, and Workspace tools accurately.',
    mcpHint,
    'Use gmail_scan, gmail_read, drive_list, drive_read_backup, drive_search, drive_read_file, calendar_list, tasks_list, telegram_status, and fetch_webpage for read-only lookups; ' +
      'propose gmail_send, gmail_reply, gmail_draft, gmail_archive, gmail_trash, gmail_delete_trash, calendar_create, calendar_update, tasks_create, tasks_complete, telegram_send, drive_backup, and drive_delete for user approval. ' +
      'For deleting mail older than 30 days without mentioning Trash, scan category "old30d" and immediately propose gmail_trash (passing query "older_than:30d -in:trash" and/or messageIds). ' +
      'When Trash is mentioned, scan category "oldTrash" (default in:trash older_than:30d) and immediately propose gmail_delete_trash. ' +
      'Show up to 10 detailed highlights (Subject, From, Date, Snippet) plus the exact total matched count without truncating before tool calls.',
    memoryContext?.trim() ? `\n\nRelevant persistent memory & standing rules:\n${memoryContext.trim().slice(0, 2800)}` : '',
  ].filter(Boolean).join(' ');

  const out: Array<Record<string, unknown>> = [{ role: 'system', content: systemText }];

  if (documents.length > 0) {
    const parts: Array<Record<string, unknown>> = [];
    for (const doc of documents) {
      if (doc.textContent) {
        parts.push({ type: 'text', text: `Document "${doc.name}":\n${doc.textContent.slice(0, 40000)}` });
      } else if (doc.base64Data && doc.mimeType.startsWith('image/')) {
        parts.push({ type: 'text', text: `Image "${doc.name}":` });
        parts.push({ type: 'image_url', image_url: { url: `data:${doc.mimeType};base64,${doc.base64Data}` } });
      } else if (doc.base64Data) {
        parts.push({
          type: 'file',
          file: { filename: doc.name, file_data: `data:${doc.mimeType || 'application/pdf'};base64,${doc.base64Data}` },
        });
      }
    }
    if (parts.length > 0) out.push({ role: 'user', content: parts });
  }

  for (const m of messages) {
    if (m.content.trim()) out.push({ role: m.role, content: m.content });
  }
  return out;
}

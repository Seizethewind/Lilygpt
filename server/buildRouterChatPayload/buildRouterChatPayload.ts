import type { LilyAiChannel, LilyAiProfileOverrides } from '../../LilyAi/lilyAiTypes.ts';
import { composeLilyAiSystemPrompt } from '../../LilyAi/promptBuilder.ts';
import { declareAgentTools } from '../declareAgentTools/declareAgentTools.ts';
import { buildImageJsonSystemContract, hasImageAttachment, resolveResponseFormat } from '../imageJson/imageJsonHelpers.ts';
import type { AgentResponseFormat, ServerAttachedDocument, ServerChatMessage } from '../serverTypes/serverTypes.ts';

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
  mcpToolNames: string[] = [],
  responseFormat: AgentResponseFormat = 'text',
  opts?: { channel?: LilyAiChannel; botUsername?: string; overrides?: LilyAiProfileOverrides }
): Array<Record<string, unknown>> {
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const effectiveFormat = resolveResponseFormat(lastUserMsg, documents, responseFormat);
  const corePrompt = composeLilyAiSystemPrompt({
    channel: opts?.channel ?? 'web',
    engine: 'router',
    webSearchEnabled,
    responseFormat: effectiveFormat,
    hasImage: hasImageAttachment(documents),
    mcpToolNames,
    botUsername: opts?.botUsername,
    userRequest: lastUserMsg,
    memoryContext,
    overrides: opts?.overrides,
  });
  const systemText = [
    corePrompt,
    effectiveFormat === 'json' ? buildImageJsonSystemContract(lastUserMsg) : '',
  ].filter(Boolean).join('\n\n');

  const out: Array<Record<string, unknown>> = [{ role: 'system', content: systemText }];
  const docParts: Array<Record<string, unknown>> = [];
  for (const doc of documents) {
    if (doc.textContent) {
      docParts.push({ type: 'text', text: `Document "${doc.name}":\n${doc.textContent.slice(0, 40000)}` });
    } else if (doc.base64Data && doc.mimeType.startsWith('image/')) {
      docParts.push({ type: 'text', text: `Image "${doc.name}":` });
      docParts.push({ type: 'image_url', image_url: { url: `data:${doc.mimeType};base64,${doc.base64Data}` } });
    } else if (doc.base64Data) {
      docParts.push({
        type: 'file',
        file: { filename: doc.name, file_data: `data:${doc.mimeType || 'application/pdf'};base64,${doc.base64Data}` },
      });
    }
  }

  const validMessages = messages.filter((m) => m.content.trim());
  const lastUserIdx = validMessages.map((m) => m.role).lastIndexOf('user');
  if (docParts.length > 0 && lastUserIdx < 0) out.push({ role: 'user', content: docParts });
  validMessages.forEach((m, idx) => {
    if (docParts.length > 0 && idx === lastUserIdx) {
      out.push({ role: 'user', content: [...docParts, { type: 'text', text: m.content }] });
    } else {
      out.push({ role: m.role, content: m.content });
    }
  });
  return out;
}

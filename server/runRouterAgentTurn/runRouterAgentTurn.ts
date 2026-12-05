import type { LilyAiChannel, LilyAiProfileOverrides } from '../../LilyAi/lilyAiTypes.ts';
import { buildRouterMessages, buildRouterTools } from '../buildRouterChatPayload/buildRouterChatPayload.ts';
import { dispatchSpecialistToolCall } from '../dispatchSpecialistToolCall/dispatchSpecialistToolCall.ts';
import { fetchRouterStreamTurn } from '../fetchRouterStreamTurn/fetchRouterStreamTurn.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { loadActiveMcpRegistry } from '../mcpAgentBridge/mcpAgentBridge.ts';
import type {
  AgentResponseFormat,
  ServerAttachedDocument,
  ServerChatMessage,
  ServerGroundingSource,
  ServerTraceEvent,
  ServerWorkspaceProposal,
} from '../serverTypes/serverTypes.ts';

export async function runRouterAgentTurn(params: {
  messages: ServerChatMessage[];
  documents: ServerAttachedDocument[];
  webSearchEnabled: boolean;
  responseFormat?: AgentResponseFormat;
  channel?: LilyAiChannel;
  botUsername?: string;
  lilyAiOverrides?: LilyAiProfileOverrides;
  memoryContext?: string;
  userId?: string;
  googleAccessToken?: string;
  signal: AbortSignal;
  onTrace: (event: ServerTraceEvent) => void;
  onDelta: (text: string) => void;
  onSources: (sources: ServerGroundingSource[]) => void;
  onProposal: (proposal: ServerWorkspaceProposal) => void;
}): Promise<void> {
  if (manageProviderPools({ mode: 'count', provider: 'router' }).count === 0) {
    throw new Error('Add a Router entry (label, key, URL) in Settings > Server Env to route to Router.');
  }

  const mcpRegistry = await loadActiveMcpRegistry();
  for (const warn of mcpRegistry.warnings) {
    params.onTrace({ id: `mcp-warn-${Date.now()}`, type: 'error', label: 'MCP Discovery', detail: warn, status: 'error' });
  }
  const workingMessages = buildRouterMessages(
    params.messages,
    params.documents,
    params.webSearchEnabled,
    params.memoryContext,
    Array.from(mcpRegistry.bindings.keys()),
    params.responseFormat ?? 'text',
    { channel: params.channel ?? 'web', botUsername: params.botUsername, overrides: params.lilyAiOverrides }
  );
  const tools = buildRouterTools(params.webSearchEnabled, mcpRegistry.routerTools);
  const sourcesMap = new Map<string, ServerGroundingSource>();
  const previewCache = new Map<string, Record<string, unknown>>();
  const hasImageDocs = params.documents.some((d) => d.mimeType.startsWith('image/'));

  for (let step = 0; step < 8; step++) {
    if (params.signal.aborted) return;
    const stepStart = Date.now();
    const thinkId = `router-step-${step}-${stepStart}`;
    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: `Router · Step ${step + 1}`,
      detail:
        params.responseFormat === 'json' && hasImageDocs
          ? 'Analyzing image and extracting structured JSON'
          : hasImageDocs
            ? 'Analyzing attached image with Router Vision'
            : params.webSearchEnabled
              ? 'Processing with web search and tools'
              : 'Processing specialist request',
      status: 'running',
    });

    const { content: assistantContent, toolCalls, model } = await fetchRouterStreamTurn({
      messages: workingMessages,
      tools,
      signal: params.signal,
      onDelta: params.onDelta,
    });

    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: `Router (${model}) · Step ${step + 1}`,
      detail: toolCalls.length > 0 ? `Invoking ${toolCalls.length} tool(s)` : 'Response ready',
      status: 'completed',
      durationMs: Date.now() - stepStart,
    });

    if (toolCalls.length === 0) break;
    if (assistantContent.trim()) params.onDelta('\n\n');

    workingMessages.push({
      role: 'assistant',
      content: assistantContent,
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      const toolName = tc.function?.name ?? 'unknownTool';
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc.function?.arguments ? (JSON.parse(tc.function.arguments) as Record<string, unknown>) : {};
      } catch {
        parsedArgs = {};
      }
      const callStart = Date.now();
      const callId = `router-tool-${step}-${toolName}-${callStart}`;
      params.onTrace({ id: callId, type: 'tool_call', label: `Tool · ${toolName}`, detail: JSON.stringify(parsedArgs), status: 'running' });

      try {
        const executed = await dispatchSpecialistToolCall({
          toolName,
          args: parsedArgs,
          documents: params.documents,
          userId: params.userId,
          googleAccessToken: params.googleAccessToken,
          previewCache,
          mcpRegistry,
          onProposal: params.onProposal,
          onSources: (found) => {
            for (const s of found) sourcesMap.set(s.url, s);
            params.onSources(Array.from(sourcesMap.values()));
          },
        });
        params.onTrace({ id: callId, type: 'tool_result', label: `Result · ${toolName}`, detail: executed.summary, status: 'completed', durationMs: Date.now() - callStart });
        workingMessages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(executed.output) });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Tool error';
        params.onTrace({ id: callId, type: 'error', label: `Tool Error · ${toolName}`, detail: msg, status: 'error', durationMs: Date.now() - callStart });
        workingMessages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify({ error: msg }) });
      }
    }
  }
}

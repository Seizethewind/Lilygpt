import { buildRouterEndpoint } from '../buildRouterEndpoint/buildRouterEndpoint.ts';
import { buildRouterMessages, buildRouterTools } from '../buildRouterChatPayload/buildRouterChatPayload.ts';
import { dispatchSpecialistToolCall } from '../dispatchSpecialistToolCall/dispatchSpecialistToolCall.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import type {
  ServerAttachedDocument,
  ServerChatMessage,
  ServerGroundingSource,
  ServerTraceEvent,
  ServerWorkspaceProposal,
} from '../serverTypes/serverTypes.ts';

const DEFAULT_ROUTER_MODEL = 'gpt-4o-mini';

interface RouterCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
      tool_calls?: Array<{ id: string; function?: { name?: string; arguments?: string } }>;
    };
  }>;
}

async function fetchRouterTurn(params: {
  messages: Array<Record<string, unknown>>;
  tools: unknown[];
  signal: AbortSignal;
}): Promise<{ data: RouterCompletionResponse; model: string }> {
  const { attempts } = manageProviderPools({ mode: 'acquire', provider: 'router' });
  if (attempts.length === 0) {
    throw new Error('No Router entries configured. Add one in Settings > Server Env.');
  }

  let lastErr = 'All Router entries failed.';
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const { entry } = attempt;
    const model = entry.model || DEFAULT_ROUTER_MODEL;

    let res: Response;
    try {
      res = await fetch(buildRouterEndpoint(entry.url ?? ''), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.apiKey}` },
        signal: params.signal,
        body: JSON.stringify({ model, messages: params.messages, tools: params.tools }),
      });
    } catch (err) {
      if (params.signal.aborted) throw err;
      lastErr = `Router "${entry.label}" failed: ${err instanceof Error ? err.message : 'request error'}.`;
      if (i + 1 >= attempts.length) throw new Error(lastErr);
      continue;
    }

    if (res.ok) {
      manageProviderPools({ mode: 'commit', provider: 'router', usedIndex: attempt.index });
      return { data: (await res.json()) as RouterCompletionResponse, model };
    }
    lastErr = `Router "${entry.label}" returned HTTP ${res.status}.`;
    if (![401, 403, 408, 429, 500, 502, 503, 504].includes(res.status) || i + 1 >= attempts.length) {
      throw new Error(lastErr);
    }
  }
  throw new Error(lastErr);
}

export async function runRouterAgentTurn(params: {
  messages: ServerChatMessage[];
  documents: ServerAttachedDocument[];
  webSearchEnabled: boolean;
  memoryContext?: string;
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

  const workingMessages = buildRouterMessages(params.messages, params.documents, params.webSearchEnabled, params.memoryContext);
  const tools = buildRouterTools(params.webSearchEnabled);
  const sourcesMap = new Map<string, ServerGroundingSource>();
  const previewCache = new Map<string, Record<string, unknown>>();

  for (let step = 0; step < 4; step++) {
    if (params.signal.aborted) return;
    const stepStart = Date.now();
    const thinkId = `router-step-${step}-${stepStart}`;
    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: `Router · Step ${step + 1}`,
      detail: params.webSearchEnabled ? 'Processing with web search and tools' : 'Processing specialist request',
      status: 'running',
    });

    const { data: responseData, model } = await fetchRouterTurn({
      messages: workingMessages,
      tools,
      signal: params.signal,
    });
    const assistantMsg = responseData.choices?.[0]?.message;
    const toolCalls = assistantMsg?.tool_calls ?? [];

    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: `Router (${model}) · Step ${step + 1}`,
      detail: toolCalls.length > 0 ? `Invoking ${toolCalls.length} tool(s)` : 'Response ready',
      status: 'completed',
      durationMs: Date.now() - stepStart,
    });

    if (assistantMsg?.content) params.onDelta(assistantMsg.content);
    if (toolCalls.length === 0) break;

    workingMessages.push({
      role: 'assistant',
      content: assistantMsg?.content ?? '',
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
          googleAccessToken: params.googleAccessToken,
          previewCache,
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

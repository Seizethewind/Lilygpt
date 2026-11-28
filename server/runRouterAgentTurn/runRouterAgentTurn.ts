import { buildRouterMessages, buildRouterTools } from '../buildRouterChatPayload/buildRouterChatPayload.ts';
import { dispatchSpecialistToolCall } from '../dispatchSpecialistToolCall/dispatchSpecialistToolCall.ts';
import { manageServerEnv } from '../serverEnvRegistry/serverEnvRegistry.ts';
import type {
  ServerAttachedDocument,
  ServerChatMessage,
  ServerGroundingSource,
  ServerTraceEvent,
  ServerWorkspaceProposal,
} from '../serverTypes/serverTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

interface RouterCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
      tool_calls?: Array<{ id: string; function?: { name?: string; arguments?: string } }>;
    };
  }>;
}

async function fetchRouterTurn(params: {
  endpoint: string;
  model: string;
  messages: Array<Record<string, unknown>>;
  tools: unknown[];
  signal: AbortSignal;
}): Promise<RouterCompletionResponse> {
  const { attempts } = manageServerEnv({ mode: 'acquireKeys', name: 'VERIFIER_API_KEY' });
  if (attempts.length === 0) {
    throw new Error('VERIFIER_API_KEY is empty. Configure it in Server Env.');
  }
  let lastErr = 'All Router API keys failed.';
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const res = await fetch(params.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${attempt.key}` },
      signal: params.signal,
      body: JSON.stringify({ model: params.model, messages: params.messages, tools: params.tools }),
    });
    if (res.ok) {
      manageServerEnv({ mode: 'commitKey', name: 'VERIFIER_API_KEY', usedIndex: attempt.index });
      return (await res.json()) as RouterCompletionResponse;
    }
    lastErr = `Router slot ${attempt.slot} returned HTTP ${res.status}.`;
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
  googleAccessToken?: string;
  signal: AbortSignal;
  onTrace: (event: ServerTraceEvent) => void;
  onDelta: (text: string) => void;
  onSources: (sources: ServerGroundingSource[]) => void;
  onProposal: (proposal: ServerWorkspaceProposal) => void;
}): Promise<void> {
  const rawUrl = process.env.VERIFIER_ROUTER_URL?.trim();
  const model = process.env.VERIFIER_MODEL?.trim() || 'gpt-4o-mini';
  if (!rawUrl || !process.env.VERIFIER_API_KEY?.trim()) {
    throw new Error('VERIFIER_ROUTER_URL and VERIFIER_API_KEY must be set in Server Env to route to Router.');
  }

  const baseUrl = validateRouterUrl(rawUrl);
  const endpoint = baseUrl.pathname.endsWith('/chat/completions')
    ? baseUrl.toString()
    : `${baseUrl.toString().replace(/\/+$/, '')}/chat/completions`;

  const workingMessages = buildRouterMessages(params.messages, params.documents, params.webSearchEnabled);
  const tools = buildRouterTools(params.webSearchEnabled);
  const sourcesMap = new Map<string, ServerGroundingSource>();

  for (let step = 0; step < 4; step++) {
    if (params.signal.aborted) return;
    const stepStart = Date.now();
    const thinkId = `router-step-${step}-${stepStart}`;
    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: `Router (${model}) · Step ${step + 1}`,
      detail: params.webSearchEnabled ? 'Processing with web search and tools' : 'Processing specialist request',
      status: 'running',
    });

    const responseData = await fetchRouterTurn({
      endpoint,
      model,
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

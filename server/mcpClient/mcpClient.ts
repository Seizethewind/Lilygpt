import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import type { McpToolCallOutput, McpToolDescriptor } from '../mcpTypes/mcpTypes.ts';
import type { ProviderEntry } from '../providerPoolTypes/providerPoolTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

const MCP_PROTOCOL_VERSION = '2025-03-26';
const MCP_TIMEOUT_MS = 25_000;
const MUTATING_NAME_RE = /(?:^|_)(send|post|webhook|update|create|delete|remove|write|dispatch|publish|notify)(?:_|$)/i;

interface JsonRpcEnvelope {
  jsonrpc?: string;
  id?: string | number | null;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string };
}

function parseRpcPayload(rawText: string, contentType: string, expectedId: string | number): JsonRpcEnvelope {
  if (/json/i.test(contentType) && !/event-stream/i.test(contentType)) {
    return JSON.parse(rawText) as JsonRpcEnvelope;
  }
  const parsedItems: JsonRpcEnvelope[] = [];
  for (const line of rawText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      parsedItems.push(JSON.parse(payload) as JsonRpcEnvelope);
    } catch {
      // Skip non-JSON SSE control frames.
    }
  }
  const matched = parsedItems.find((item) => item.id === expectedId);
  if (matched) return matched;
  const fallback = [...parsedItems].reverse().find((item) => item.result !== undefined || item.error !== undefined);
  if (fallback) return fallback;
  if (rawText.trim().startsWith('{')) return JSON.parse(rawText) as JsonRpcEnvelope;
  throw new Error('MCP server returned an empty or unreadable response.');
}

async function postMcpRpc(params: {
  server: ProviderEntry;
  method: string;
  rpcParams?: Record<string, unknown>;
  sessionId?: string | null;
}): Promise<{ result: Record<string, unknown>; sessionId: string | null }> {
  const url = validateRouterUrl(params.server.url ?? '', `MCP server "${params.server.label}" URL`).toString();
  const id = `${params.method}-${Date.now()}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  const cleanKey = params.server.apiKey.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '').trim();
  if (cleanKey) headers.Authorization = `Bearer ${cleanKey}`;
  if (params.sessionId) headers['mcp-session-id'] = params.sessionId;

  const res = await fetch(url, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(MCP_TIMEOUT_MS),
    body: JSON.stringify({ jsonrpc: '2.0', id, method: params.method, params: params.rpcParams ?? {} }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(`MCP server "${params.server.label}" rejected the Bearer token (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`MCP server "${params.server.label}" returned HTTP ${res.status}.`);
  }

  const text = await res.text();
  const envelope = parseRpcPayload(text, res.headers.get('content-type') ?? '', id);
  if (envelope.error) {
    throw new Error(envelope.error.message || `MCP error (${envelope.error.code ?? 'unknown'})`);
  }
  return {
    result: envelope.result ?? {},
    sessionId: res.headers.get('mcp-session-id') ?? params.sessionId ?? null,
  };
}

function shouldRequireApproval(name: string, readOnlyHint?: boolean, destructiveHint?: boolean): boolean {
  if (readOnlyHint === false || destructiveHint === true) return true;
  if (readOnlyHint === true) return false;
  return MUTATING_NAME_RE.test(name);
}

function matchesPrefixFilter(toolName: string, filterSpec?: string): boolean {
  if (!filterSpec?.trim()) return true;
  const tokens = filterSpec.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) return true;
  const low = toolName.toLowerCase();
  return tokens.some((tok) => low.startsWith(tok) || low.includes(tok));
}

export async function listMcpServerTools(server: ProviderEntry): Promise<McpToolDescriptor[]> {
  const init = await postMcpRpc({
    server,
    method: 'initialize',
    rpcParams: {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'lilygpt', version: '0.1.0' },
    },
  });

  const listed = await postMcpRpc({ server, method: 'tools/list', sessionId: init.sessionId });
  const rawTools = Array.isArray(listed.result.tools) ? (listed.result.tools as Array<Record<string, unknown>>) : [];
  const tools: McpToolDescriptor[] = [];

  for (const item of rawTools) {
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name || !matchesPrefixFilter(name, server.model)) continue;
    const ann = item.annotations && typeof item.annotations === 'object' ? (item.annotations as Record<string, unknown>) : {};
    const readOnlyHint = typeof ann.readOnlyHint === 'boolean' ? ann.readOnlyHint : undefined;
    const destructiveHint = typeof ann.destructiveHint === 'boolean' ? ann.destructiveHint : undefined;
    tools.push({
      serverId: server.id,
      serverLabel: server.label,
      name,
      description: typeof item.description === 'string' ? item.description : '',
      inputSchema:
        item.inputSchema && typeof item.inputSchema === 'object'
          ? (item.inputSchema as Record<string, unknown>)
          : { type: 'object', properties: {} },
      readOnlyHint,
      destructiveHint,
      requiresApproval: shouldRequireApproval(name, readOnlyHint, destructiveHint),
    });
  }
  return tools;
}

export async function callMcpServerTool(
  server: ProviderEntry,
  toolName: string,
  args: Record<string, unknown>
): Promise<McpToolCallOutput> {
  let response: { result: Record<string, unknown>; sessionId: string | null };
  try {
    response = await postMcpRpc({ server, method: 'tools/call', rpcParams: { name: toolName, arguments: args } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (!/session|initialize|400/i.test(msg)) throw err;
    const init = await postMcpRpc({
      server,
      method: 'initialize',
      rpcParams: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'lilygpt', version: '0.1.0' } },
    });
    response = await postMcpRpc({
      server,
      method: 'tools/call',
      rpcParams: { name: toolName, arguments: args },
      sessionId: init.sessionId,
    });
  }

  const content = Array.isArray(response.result.content)
    ? (response.result.content as Array<Record<string, unknown>>)
    : [];
  const textParts = content
    .map((part) => (typeof part.text === 'string' ? part.text : JSON.stringify(part)))
    .filter(Boolean);

  return {
    serverId: server.id,
    serverLabel: server.label,
    toolName,
    isError: Boolean(response.result.isError),
    text: textParts.join('\n').trim() || JSON.stringify(response.result),
    structuredContent: response.result.structuredContent,
    raw: response.result,
  };
}

export function getConfiguredMcpServers(uid?: string): ProviderEntry[] {
  return manageProviderPools({ mode: 'acquire', provider: 'mcp', uid }).attempts.map((a) => a.entry);
}

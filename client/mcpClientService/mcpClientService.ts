import type { PendingToolProposal } from '../agentTypes/agentTypes.ts';
import { getFirebaseIdToken } from '../getFirebaseIdToken/getFirebaseIdToken.ts';

export interface InboundMcpStatus {
  configured: boolean;
  maskedToken: string;
  source: 'stored' | 'environment' | 'none';
  hasOwnerUid: boolean;
  persistent: boolean;
  updatedAt: string | null;
}

export interface DiscoveredMcpToolView {
  serverId: string;
  serverLabel: string;
  name: string;
  description: string;
  requiresApproval: boolean;
}

export interface DiscoveredMcpServerResult {
  serverId: string;
  label: string;
  url: string;
  ok: boolean;
  error?: string;
  tools: DiscoveredMcpToolView[];
}

async function authHeaders(withJson = false): Promise<Record<string, string>> {
  const token = await getFirebaseIdToken();
  if (!token) throw new Error('Sign in with Google to use MCP tools and secrets.');
  return {
    Authorization: `Bearer ${token}`,
    ...(withJson ? { 'Content-Type': 'application/json' } : {}),
  };
}

export async function fetchInboundMcpStatus(): Promise<InboundMcpStatus> {
  const res = await fetch('/api/mcp/inbound', { headers: await authHeaders() });
  const data = (await res.json().catch(() => ({}))) as { status?: InboundMcpStatus; error?: string };
  if (!res.ok || !data.status) throw new Error(data.error || `Failed to load MCP auth (${res.status}).`);
  return data.status;
}

export async function saveInboundMcpSecret(params: {
  token?: string;
  generate?: boolean;
}): Promise<{ status: InboundMcpStatus; generatedToken?: string }> {
  const res = await fetch('/api/mcp/inbound', {
    method: 'POST',
    headers: await authHeaders(true),
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    status?: InboundMcpStatus;
    generatedToken?: string;
    error?: string;
  };
  if (!res.ok || !data.status) throw new Error(data.error || `Failed to save MCP secret (${res.status}).`);
  return { status: data.status, generatedToken: data.generatedToken };
}

export async function clearInboundMcpSecret(): Promise<InboundMcpStatus> {
  const res = await fetch('/api/mcp/inbound', {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as { status?: InboundMcpStatus; error?: string };
  if (!res.ok || !data.status) throw new Error(data.error || `Failed to clear MCP secret (${res.status}).`);
  return data.status;
}

export async function discoverMcpTools(serverId?: string): Promise<{
  servers: DiscoveredMcpServerResult[];
  tools: DiscoveredMcpToolView[];
}> {
  const res = await fetch('/api/mcp/tools', {
    method: 'POST',
    headers: await authHeaders(true),
    body: JSON.stringify(serverId ? { serverId } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    servers?: DiscoveredMcpServerResult[];
    tools?: DiscoveredMcpToolView[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || `MCP discovery failed (${res.status}).`);
  return {
    servers: Array.isArray(data.servers) ? data.servers : [],
    tools: Array.isArray(data.tools) ? data.tools : [],
  };
}

export async function invokeMcpTool(params: {
  serverId?: string;
  toolName: string;
  args: Record<string, unknown>;
}): Promise<{ serverLabel: string; toolName: string; isError: boolean; text: string }> {
  const res = await fetch('/api/mcp/call', {
    method: 'POST',
    headers: await authHeaders(true),
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    serverLabel?: string;
    toolName?: string;
    isError?: boolean;
    text?: string;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || `MCP call failed (${res.status}).`);
  return {
    serverLabel: data.serverLabel ?? 'MCP',
    toolName: data.toolName ?? params.toolName,
    isError: Boolean(data.isError),
    text: data.text ?? '',
  };
}

export async function executeMcpProposal(proposal: PendingToolProposal): Promise<string> {
  const args = proposal.sampleArgs ?? {};
  const toolName = String(args.toolName ?? proposal.name);
  const serverId = typeof args.serverId === 'string' ? args.serverId : undefined;
  const toolArgs =
    args.arguments && typeof args.arguments === 'object' ? (args.arguments as Record<string, unknown>) : {};
  const res = await invokeMcpTool({ serverId, toolName, args: toolArgs });
  if (res.isError) throw new Error(res.text || `MCP tool "${toolName}" returned an error.`);
  return `[External MCP · ${res.serverLabel}:${res.toolName}]\n${res.text}`;
}

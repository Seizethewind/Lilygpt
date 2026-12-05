import { Type, type FunctionDeclaration, type Schema } from '@google/genai';
import { callMcpServerTool, getConfiguredMcpServers, listMcpServerTools } from '../mcpClient/mcpClient.ts';
import type { DiscoveredMcpToolBinding } from '../mcpTypes/mcpTypes.ts';
import type { ProviderEntry } from '../providerPoolTypes/providerPoolTypes.ts';
import type { ServerWorkspaceProposal } from '../serverTypes/serverTypes.ts';

export interface ActiveMcpRegistry {
  bindings: Map<string, DiscoveredMcpToolBinding>;
  serversById: Map<string, ProviderEntry>;
  geminiDecls: FunctionDeclaration[];
  routerTools: Array<Record<string, unknown>>;
  warnings: string[];
}

function sanitizeSegment(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'tool';
}

function buildQualifiedName(serverLabel: string, toolName: string, used: Set<string>): string {
  const base = `mcp__${sanitizeSegment(serverLabel).slice(0, 16)}__${toolName.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  let candidate = base.slice(0, 64);
  let idx = 2;
  while (used.has(candidate)) {
    const suffix = `_${idx++}`;
    candidate = `${base.slice(0, 64 - suffix.length)}${suffix}`;
  }
  used.add(candidate);
  return candidate;
}

function toGeminiType(raw: unknown): Type {
  const low = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (low === 'string') return Type.STRING;
  if (low === 'number') return Type.NUMBER;
  if (low === 'integer') return Type.INTEGER;
  if (low === 'boolean') return Type.BOOLEAN;
  if (low === 'array') return Type.ARRAY;
  return Type.OBJECT;
}

function toGeminiSchema(node: unknown): Schema {
  const rec = node && typeof node === 'object' ? (node as Record<string, unknown>) : {};
  const schemaType = toGeminiType(rec.type);
  const out: Schema = { type: schemaType };
  if (typeof rec.description === 'string' && rec.description) out.description = rec.description;
  if (Array.isArray(rec.enum)) out.enum = rec.enum.map(String);
  if (schemaType === Type.OBJECT && rec.properties && typeof rec.properties === 'object') {
    const props: Record<string, Schema> = {};
    for (const [k, v] of Object.entries(rec.properties as Record<string, unknown>)) {
      props[k] = toGeminiSchema(v);
    }
    out.properties = props;
    if (Array.isArray(rec.required)) out.required = rec.required.map(String);
  }
  if (schemaType === Type.ARRAY) {
    out.items = rec.items ? toGeminiSchema(rec.items) : { type: Type.STRING };
  }
  return out;
}

function toRouterSchema(node: unknown): Record<string, unknown> {
  const rec = node && typeof node === 'object' ? (node as Record<string, unknown>) : {};
  const typeVal = typeof rec.type === 'string' ? rec.type.toLowerCase() : 'object';
  const out: Record<string, unknown> = { type: typeVal };
  if (typeof rec.description === 'string' && rec.description) out.description = rec.description;
  if (Array.isArray(rec.enum)) out.enum = rec.enum;
  if (typeVal === 'object') {
    const props: Record<string, unknown> = {};
    if (rec.properties && typeof rec.properties === 'object') {
      for (const [k, v] of Object.entries(rec.properties as Record<string, unknown>)) {
        props[k] = toRouterSchema(v);
      }
    }
    out.properties = props;
    if (Array.isArray(rec.required)) out.required = rec.required.map(String);
  }
  if (typeVal === 'array') {
    out.items = rec.items ? toRouterSchema(rec.items) : { type: 'string' };
  }
  return out;
}

export async function loadActiveMcpRegistry(uid?: string): Promise<ActiveMcpRegistry> {
  const servers = getConfiguredMcpServers(uid);
  const bindings = new Map<string, DiscoveredMcpToolBinding>();
  const serversById = new Map<string, ProviderEntry>();
  const geminiDecls: FunctionDeclaration[] = [];
  const routerTools: Array<Record<string, unknown>> = [];
  const warnings: string[] = [];
  if (servers.length === 0) return { bindings, serversById, geminiDecls, routerTools, warnings };

  const usedNames = new Set<string>();
  const discovered = await Promise.all(
    servers.map(async (server) => {
      serversById.set(server.id, server);
      try {
        return { server, tools: await listMcpServerTools(server) };
      } catch (err) {
        warnings.push(`${server.label}: ${err instanceof Error ? err.message : 'Discovery failed'}`);
        return { server, tools: [] };
      }
    })
  );

  for (const { server, tools } of discovered) {
    for (const tool of tools) {
      const qualifiedName = buildQualifiedName(server.label, tool.name, usedNames);
      const tag = tool.requiresApproval ? '[MCP MUTATING · REQUIRES APPROVAL]' : '[MCP READ-ONLY]';
      const description = `${tag} (${server.label}:${tool.name}) ${tool.description}`.trim().slice(0, 512);
      bindings.set(qualifiedName, {
        qualifiedName,
        serverId: server.id,
        serverLabel: server.label,
        toolName: tool.name,
        description,
        inputSchema: tool.inputSchema,
        requiresApproval: tool.requiresApproval,
      });
      geminiDecls.push({ name: qualifiedName, description, parameters: toGeminiSchema(tool.inputSchema) });
      routerTools.push({
        type: 'function',
        function: { name: qualifiedName, description, parameters: toRouterSchema(tool.inputSchema) },
      });
    }
  }
  return { bindings, serversById, geminiDecls, routerTools, warnings };
}

export async function executeBoundMcpTool(params: {
  registry: ActiveMcpRegistry;
  toolName: string;
  args: Record<string, unknown>;
  onProposal: (proposal: ServerWorkspaceProposal) => void;
}): Promise<{ output: Record<string, unknown>; summary: string } | null> {
  const binding = params.registry.bindings.get(params.toolName);
  if (!binding) return null;
  const server = params.registry.serversById.get(binding.serverId);
  if (!server) throw new Error(`MCP server "${binding.serverLabel}" is no longer available.`);

  if (binding.requiresApproval) {
    const proposal: ServerWorkspaceProposal = {
      toolName: 'mcp_tool_call',
      targetRuntime: 'mcp-action',
      description: `MCP (${binding.serverLabel}) · ${binding.toolName}`,
      args: {
        serverId: binding.serverId,
        serverLabel: binding.serverLabel,
        toolName: binding.toolName,
        arguments: params.args,
      },
    };
    params.onProposal(proposal);
    return {
      output: {
        status: 'pending_user_approval',
        server: binding.serverLabel,
        toolName: binding.toolName,
        instruction: 'An Approve & Run card was queued. Summarize the parameters and ask the user to click Approve & Run.',
      },
      summary: `Queued approval card: ${proposal.description}`,
    };
  }

  const res = await callMcpServerTool(server, binding.toolName, params.args);
  return {
    output: {
      server: res.serverLabel,
      toolName: res.toolName,
      isError: res.isError,
      result: res.structuredContent ?? res.text,
    },
    summary: `MCP ${res.serverLabel}:${res.toolName} ${res.isError ? 'returned error' : 'completed'}`,
  };
}

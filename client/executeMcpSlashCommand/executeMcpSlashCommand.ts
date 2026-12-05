import type { PendingToolProposal, TraceStep } from '../agentTypes/agentTypes.ts';
import { buildWorkspaceToolProposal } from '../executeWorkspaceAgentTool/executeWorkspaceAgentTool.ts';
import { discoverMcpTools, invokeMcpTool } from '../mcpClientService/mcpClientService.ts';

export type ParsedMcpCommand =
  | { kind: 'mcp-tools' }
  | { kind: 'mcp-call'; toolName: string; args: Record<string, unknown> };

function coerceArgValue(raw: string): unknown {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  if ((raw.startsWith('{') && raw.endsWith('}')) || (raw.startsWith('[') && raw.endsWith(']'))) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

export function parseMcpSlashTokens(
  rest: string[]
): { ok: true; command: ParsedMcpCommand } | { ok: false; error: string } {
  const sub = (rest[0] ?? 'tools').toLowerCase();
  if (sub === 'tools' || sub === 'list') {
    return { ok: true, command: { kind: 'mcp-tools' } };
  }
  if (sub === 'call') {
    const toolName = (rest[1] ?? '').trim();
    if (!toolName) {
      return { ok: false, error: 'Specify a tool name, e.g. /mcp call lily_status' };
    }
    const args: Record<string, unknown> = {};
    for (const tok of rest.slice(2)) {
      const idx = tok.indexOf(':');
      if (idx <= 0) {
        return { ok: false, error: `Use key:value syntax for MCP arguments (got "${tok}").` };
      }
      const key = tok.slice(0, idx).trim();
      const val = tok.slice(idx + 1).trim();
      if (!key) continue;
      args[key] = coerceArgValue(val);
    }
    return { ok: true, command: { kind: 'mcp-call', toolName, args } };
  }
  return { ok: false, error: 'Unknown /mcp action. Use `/mcp tools` or `/mcp call <tool> key:value`.' };
}

export async function runMcpSlashCommand(cmd: ParsedMcpCommand): Promise<{
  assistantText: string;
  traceSteps: TraceStep[];
  proposals?: PendingToolProposal[];
}> {
  const discovered = await discoverMcpTools();
  if (discovered.servers.length === 0) {
    throw new Error('No external MCP servers configured yet. Add one in Settings > Server Env.');
  }

  if (cmd.kind === 'mcp-tools') {
    const lines: string[] = ['### External MCP Tools', ''];
    for (const srv of discovered.servers) {
      lines.push(`**${srv.label}** (\`${srv.url}\`)`);
      if (!srv.ok) {
        lines.push(`- Error: ${srv.error ?? 'Failed to connect'}`);
      } else if (srv.tools.length === 0) {
        lines.push('- No tools exposed');
      } else {
        for (const t of srv.tools) {
          const mode = t.requiresApproval ? 'Approve & Run' : 'Read-only';
          lines.push(`- \`${t.name}\` (${mode}) — ${t.description || 'No description'}`);
        }
      }
      lines.push('');
    }
    return {
      assistantText: lines.join('\n').trim(),
      traceSteps: [
        {
          id: `cmd-mcp-${Date.now()}`,
          type: 'tool_result',
          label: 'MCP Discovery',
          detail: `${discovered.tools.length} tool(s) across ${discovered.servers.length} server(s)`,
          status: 'completed',
        },
      ],
    };
  }

  const match = discovered.tools.find(
    (t) => t.name.toLowerCase() === cmd.toolName.toLowerCase()
  );
  if (!match) {
    throw new Error(`MCP tool "${cmd.toolName}" not found on configured servers. Run \`/mcp tools\` first.`);
  }

  if (match.requiresApproval) {
    const proposal = buildWorkspaceToolProposal('mcp_tool_call', {
      serverId: match.serverId,
      serverLabel: match.serverLabel,
      toolName: match.name,
      arguments: cmd.args,
    });
    return {
      assistantText: `Prepared mutating MCP tool \`${match.name}\` on **${match.serverLabel}**. Review the card below and click **Approve & Run**.`,
      traceSteps: [
        {
          id: `cmd-mcp-${Date.now()}`,
          type: 'tool_call',
          label: `MCP Proposal · ${match.name}`,
          detail: `Queued approval for ${match.serverLabel}`,
          status: 'completed',
        },
      ],
      proposals: [proposal],
    };
  }

  const res = await invokeMcpTool({
    serverId: match.serverId,
    toolName: match.name,
    args: cmd.args,
  });
  return {
    assistantText: [`### MCP · ${res.serverLabel}:${res.toolName}`, '', '```json', res.text, '```'].join('\n'),
    traceSteps: [
      {
        id: `cmd-mcp-${Date.now()}`,
        type: res.isError ? 'error' : 'tool_result',
        label: `MCP · ${res.toolName}`,
        detail: res.isError ? 'Returned tool error' : `Executed on ${res.serverLabel}`,
        status: res.isError ? 'error' : 'completed',
      },
    ],
  };
}

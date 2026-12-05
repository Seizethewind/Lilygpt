import type { Request, Response } from 'express';
import { callMcpServerTool, getConfiguredMcpServers, listMcpServerTools } from '../mcpClient/mcpClient.ts';
import {
  clearInboundMcpToken,
  getInboundMcpStatus,
  saveInboundMcpToken,
  syncInboundMcpAuth,
} from '../mcpInboundAuth/mcpInboundAuth.ts';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';

function generateSecureMcpToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `lily_mcp_${hex}`;
}

export async function handleMcpProxyRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const action = String(req.params?.action ?? '');
  const method = req.method.toUpperCase();

  try {
    if (action === 'inbound') {
      await syncInboundMcpAuth(user.uid);
      if (method === 'GET') {
        res.json({ status: getInboundMcpStatus(user.uid) });
        return;
      }
      if (method === 'POST') {
        const body = (req.body ?? {}) as { token?: string; generate?: boolean };
        const shouldGenerate = body.generate === true;
        const token = shouldGenerate ? generateSecureMcpToken() : String(body.token ?? '').trim();
        const status = await saveInboundMcpToken({ token, ownerUid: user.uid });
        res.json({ status, ...(shouldGenerate ? { generatedToken: token } : {}) });
        return;
      }
      if (method === 'DELETE') {
        res.json({ status: await clearInboundMcpToken(user.uid) });
        return;
      }
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    await syncProviderPools(user.uid, true);
    const servers = getConfiguredMcpServers(user.uid);

    if (action === 'tools' && method === 'POST') {
      const body = (req.body ?? {}) as { serverId?: string };
      const targets = body.serverId ? servers.filter((s) => s.id === body.serverId) : servers;
      if (body.serverId && targets.length === 0) {
        res.status(404).json({ error: 'MCP server entry not found.' });
        return;
      }

      const settled = await Promise.all(
        targets.map(async (server) => {
          try {
            const tools = await listMcpServerTools(server);
            return { serverId: server.id, label: server.label, url: server.url ?? '', ok: true, tools };
          } catch (err) {
            return {
              serverId: server.id,
              label: server.label,
              url: server.url ?? '',
              ok: false,
              error: err instanceof Error ? err.message : 'MCP discovery failed.',
              tools: [],
            };
          }
        })
      );
      res.json({ servers: settled, tools: settled.flatMap((s) => s.tools) });
      return;
    }

    if (action === 'call' && method === 'POST') {
      const body = (req.body ?? {}) as { serverId?: string; toolName?: string; args?: Record<string, unknown> };
      const toolName = String(body.toolName ?? '').trim();
      if (!toolName) {
        res.status(400).json({ error: 'toolName is required.' });
        return;
      }
      const server = body.serverId ? servers.find((s) => s.id === body.serverId) : servers[0];
      if (!server) {
        res.status(404).json({ error: 'No matching external MCP server is configured in Settings > Server Env.' });
        return;
      }
      const args = body.args && typeof body.args === 'object' ? body.args : {};
      const output = await callMcpServerTool(server, toolName, args);
      res.json(output);
      return;
    }

    res.status(404).json({ error: 'Unsupported MCP action.' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'MCP request failed.' });
  }
}

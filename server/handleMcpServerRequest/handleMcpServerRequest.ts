import type { Request, Response } from 'express';
import { verifyMcpBearerHeader } from '../mcpInboundAuth/mcpInboundAuth.ts';
import { executeLilygptMcpTool, listLilygptMcpTools } from '../mcpServerTools/mcpServerTools.ts';

const MCP_PROTOCOL_VERSION = '2025-03-26';

function sendRpcResult(req: Request, res: Response, id: unknown, result: unknown): void {
  const envelope = { jsonrpc: '2.0', id: id ?? null, result };
  const accept = String(req.headers.accept ?? '');
  if (/text\/event-stream/i.test(accept) && !/application\/json/i.test(accept)) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(`event: message\ndata: ${JSON.stringify(envelope)}\n\n`);
    return;
  }
  res.json(envelope);
}

export async function handleMcpServerRequest(req: Request, res: Response): Promise<void> {
  if (req.method.toUpperCase() !== 'POST') {
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed. Use POST /mcp with JSON-RPC 2.0.' },
      id: null,
    });
    return;
  }

  const body = (req.body ?? {}) as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };
  const rpcId = body.id ?? null;

  const auth = await verifyMcpBearerHeader(req.headers.authorization);
  if (!auth.ok) {
    res.status(auth.status).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: auth.message },
      id: rpcId,
    });
    return;
  }

  const method = typeof body.method === 'string' ? body.method : '';
  if (method === 'initialize') {
    sendRpcResult(req, res, rpcId, {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'lilygpt', version: '0.1.0' },
    });
    return;
  }

  if (method === 'notifications/initialized' || method === 'ping') {
    sendRpcResult(req, res, rpcId, {});
    return;
  }

  if (method === 'tools/list') {
    sendRpcResult(req, res, rpcId, { tools: listLilygptMcpTools() });
    return;
  }

  if (method === 'tools/call') {
    const rpcParams = body.params ?? {};
    const toolName = typeof rpcParams.name === 'string' ? rpcParams.name : '';
    const args =
      rpcParams.arguments && typeof rpcParams.arguments === 'object'
        ? (rpcParams.arguments as Record<string, unknown>)
        : {};
    try {
      const output = await executeLilygptMcpTool(toolName, args, auth.ownerUid);
      sendRpcResult(req, res, rpcId, {
        content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
        isError: false,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MCP tool execution failed.';
      sendRpcResult(req, res, rpcId, {
        content: [{ type: 'text', text: msg }],
        isError: true,
      });
    }
    return;
  }

  res.status(400).json({
    jsonrpc: '2.0',
    error: { code: -32601, message: `Unsupported MCP method: ${method || '(empty)'}` },
    id: rpcId,
  });
}

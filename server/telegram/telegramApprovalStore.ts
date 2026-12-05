import { callMcpServerTool, getConfiguredMcpServers } from '../mcpClient/mcpClient.ts';
import { providerPoolState } from '../providerPoolState/providerPoolState.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';
import {
  answerTelegramCallback,
  editTelegramMessage,
  sendTelegramReplyChunks,
} from './telegramApiClient.ts';

export interface PendingTelegramApproval {
  id: string;
  uid: string;
  chatId: string;
  serverId: string;
  serverLabel: string;
  toolName: string;
  arguments: Record<string, unknown>;
  createdAt: number;
}

const MEMORY_PENDING = new Map<string, PendingTelegramApproval>();
const pendingKey = (id: string) => `telegram-pending-v1:${id}`;

function randomActionId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function stageTelegramMcpApproval(params: {
  uid: string;
  chatId: string;
  botToken: string;
  serverId: string;
  serverLabel: string;
  toolName: string;
  args: Record<string, unknown>;
}): Promise<string> {
  const id = randomActionId();
  const record: PendingTelegramApproval = {
    id,
    uid: params.uid,
    chatId: params.chatId,
    serverId: params.serverId,
    serverLabel: params.serverLabel,
    toolName: params.toolName,
    arguments: params.args,
    createdAt: Date.now(),
  };

  MEMORY_PENDING.set(id, record);
  const kv = providerPoolState.kv;
  if (kv) await kv.put(pendingKey(id), JSON.stringify(record));

  const preview = [
    `🔐 **Approval Required · MCP Tool**`,
    `- **Server:** ${params.serverLabel}`,
    `- **Tool:** \`${params.toolName}\``,
    '',
    '```json',
    JSON.stringify(params.args, null, 2).slice(0, 1200),
    '```',
  ].join('\n');

  await sendTelegramReplyChunks(params.botToken, params.chatId, preview, [
    [
      { text: '✅ Approve & Run', callback_data: `tg-app:${id}` },
      { text: '❌ Reject', callback_data: `tg-rej:${id}` },
    ],
  ]);
  return id;
}

async function consumePending(id: string, chatId: string): Promise<PendingTelegramApproval | null> {
  let found: PendingTelegramApproval | null = null;
  const kv = providerPoolState.kv;
  if (kv) {
    try {
      const raw = await kv.get(pendingKey(id), 'json');
      if (raw && typeof raw === 'object') found = raw as PendingTelegramApproval;
      if (kv.delete) {
        await kv.delete(pendingKey(id)).catch(() => {});
      } else {
        await kv.put(pendingKey(id), JSON.stringify({})).catch(() => {});
      }
    } catch {
      // Fallback to memory map.
    }
  }
  if (!found) found = MEMORY_PENDING.get(id) ?? null;
  MEMORY_PENDING.delete(id);
  if (!found || found.chatId !== chatId) return null;
  if (Date.now() - found.createdAt > 15 * 60 * 1000) return null;
  return found;
}

export async function handleTelegramCallbackQuery(params: {
  botToken: string;
  chatId: string;
  messageId: number;
  callbackQueryId: string;
  data: string;
}): Promise<void> {
  const match = params.data.match(/^tg-(app|rej):([a-f0-9]+)$/i);
  if (!match) {
    await answerTelegramCallback(params.botToken, params.callbackQueryId, 'Unknown button action.');
    return;
  }

  const mode = match[1].toLowerCase();
  const pending = await consumePending(match[2], params.chatId);
  if (!pending) {
    await answerTelegramCallback(params.botToken, params.callbackQueryId, 'This approval expired or was already used.');
    await editTelegramMessage(params.botToken, params.chatId, params.messageId, '⌛ **Approval expired or already processed.**');
    return;
  }

  if (mode === 'rej') {
    await answerTelegramCallback(params.botToken, params.callbackQueryId, 'Cancelled');
    await editTelegramMessage(
      params.botToken,
      params.chatId,
      params.messageId,
      `❌ **Rejected** \`${pending.toolName}\` on **${pending.serverLabel}**.`
    );
    return;
  }

  await answerTelegramCallback(params.botToken, params.callbackQueryId, 'Running MCP tool...');
  try {
    await syncProviderPools(pending.uid, true);
    const server = getConfiguredMcpServers(pending.uid).find((s) => s.id === pending.serverId);
    if (!server) throw new Error(`External MCP server "${pending.serverLabel}" is no longer configured.`);
    const res = await callMcpServerTool(server, pending.toolName, pending.arguments);
    const header = res.isError ? '⚠️ **Executed with Error**' : '✅ **Approved & Executed**';
    const body = `${header} · \`${res.serverLabel}:${res.toolName}\`\n\n\`\`\`\n${res.text.slice(0, 2600)}\n\`\`\``;
    await editTelegramMessage(params.botToken, params.chatId, params.messageId, body);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'MCP execution failed.';
    await editTelegramMessage(
      params.botToken,
      params.chatId,
      params.messageId,
      `⚠️ **MCP Execution Failed** · \`${pending.toolName}\`\n\n${msg}`
    );
  }
}

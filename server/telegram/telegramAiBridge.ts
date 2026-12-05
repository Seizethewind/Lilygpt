import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { runAgentTurn } from '../runAgentTurn/runAgentTurn.ts';
import { runRouterAgentTurn } from '../runRouterAgentTurn/runRouterAgentTurn.ts';
import type { ServerGroundingSource, ServerTraceEvent, ServerWorkspaceProposal } from '../serverTypes/serverTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';
import { sendTelegramChatAction, sendTelegramReplyChunks } from './telegramApiClient.ts';
import { stageTelegramMcpApproval } from './telegramApprovalStore.ts';
import { recallTelegramMemoryContext, syncTelegramTurnToCloud } from './telegramCloudSync.ts';
import { loadTelegramTurns, saveTelegramTurns } from './telegramStore.ts';

export async function runTelegramAiTurn(params: {
  uid: string;
  chatId: string;
  botToken: string;
  botUsername: string;
  userText: string;
}): Promise<void> {
  const startedAt = Date.now();
  await sendTelegramChatAction(params.botToken, params.chatId, 'typing');
  await syncProviderPools(true);

  const [priorTurns, memoryHint] = await Promise.all([
    loadTelegramTurns(params.chatId),
    recallTelegramMemoryContext(params.uid, params.userText),
  ]);

  const telegramPromptPrefix = [
    'Channel: Two-way Telegram Bot (@' + (params.botUsername || 'LilyAi') + '). Keep answers crisp, clear, and readable on mobile.',
    'If the user asks to perform Gmail, Google Drive, Calendar, or Tasks actions, explain clearly that Google Workspace OAuth stays on the Lilygpt website.',
    memoryHint ? `Recalled Lilygpt Cloud Memories:\n${memoryHint}` : '',
  ].filter(Boolean).join('\n\n');

  const messages = [
    ...priorTurns.map((t) => ({ role: t.role, content: t.content })),
    { role: 'user' as const, content: params.userText },
  ];

  const routers = manageProviderPools({ mode: 'count', provider: 'router' }).count;
  const geminis = manageProviderPools({ mode: 'count', provider: 'gemini' }).count;
  const runners: Array<'router' | 'gemini'> =
    routers > 0 && geminis > 0 ? ['router', 'gemini'] : routers > 0 ? ['router'] : geminis > 0 ? ['gemini'] : [];

  if (runners.length === 0) {
    await sendTelegramReplyChunks(
      params.botToken,
      params.chatId,
      '⚠️ No Router or Gemini API key is configured in **Settings > Server Env**.'
    );
    return;
  }

  let replyText = '';
  let usedVia: 'router' | 'gemini' = runners[0];
  const traces: ServerTraceEvent[] = [];
  const sources: ServerGroundingSource[] = [];
  const proposals: ServerWorkspaceProposal[] = [];

  for (let i = 0; i < runners.length; i++) {
    usedVia = runners[i];
    const fn = usedVia === 'router' ? runRouterAgentTurn : runAgentTurn;
    let draft = '';
    try {
      await fn({
        messages,
        documents: [],
        webSearchEnabled: true,
        memoryContext: telegramPromptPrefix,
        userId: params.uid,
        signal: AbortSignal.timeout(45_000),
        onTrace: (ev) => traces.push(ev),
        onDelta: (chunk) => { draft += chunk; },
        onSources: (found) => {
          sources.splice(0, sources.length, ...found);
        },
        onProposal: (p) => proposals.push(p),
      });
      replyText = draft.trim();
      break;
    } catch (err) {
      if (draft.trim() || i + 1 >= runners.length) {
        const msg = err instanceof Error ? err.message : 'AI execution failed.';
        await sendTelegramReplyChunks(params.botToken, params.chatId, `⚠️ ${msg}`);
        await syncTelegramTurnToCloud({
          uid: params.uid, chatId: params.chatId, botUsername: params.botUsername,
          userText: params.userText, assistantText: msg, routedVia: usedVia,
          traces, sources, durationMs: Date.now() - startedAt, outcome: 'failed', errorDetail: msg,
        });
        return;
      }
    }
  }

  const workspaceBlocked = proposals.filter((p) => p.targetRuntime !== 'mcp-action' && p.toolName !== 'telegram_send');
  if (workspaceBlocked.length > 0 && !/website|web app|browser/i.test(replyText)) {
    replyText = [
      replyText,
      '',
      'ℹ️ Google Workspace mutations (Gmail / Drive / Calendar / Tasks) require browser OAuth approval on the Lilygpt website.',
    ].filter(Boolean).join('\n');
  }

  const finalBody = [
    replyText || (proposals.length > 0 ? 'Staged action below for your approval:' : 'Done.'),
    ...(sources.length > 0
      ? ['', '**Sources:**', ...sources.slice(0, 5).map((s) => `- [${s.title || s.url}](${s.url})`)]
      : []),
  ].join('\n');

  await sendTelegramReplyChunks(params.botToken, params.chatId, finalBody);

  for (const p of proposals) {
    if (p.targetRuntime === 'mcp-action') {
      await stageTelegramMcpApproval({
        uid: params.uid,
        chatId: params.chatId,
        botToken: params.botToken,
        serverId: String(p.args.serverId ?? ''),
        serverLabel: String(p.args.serverLabel ?? 'External MCP'),
        toolName: String(p.args.toolName ?? p.toolName),
        args: (p.args.arguments && typeof p.args.arguments === 'object' ? p.args.arguments : {}) as Record<string, unknown>,
      });
    }
  }

  const now = new Date().toISOString();
  await saveTelegramTurns(params.chatId, [
    ...priorTurns,
    { role: 'user', content: params.userText, createdAt: now },
    { role: 'assistant', content: finalBody, createdAt: now },
  ]);

  await syncTelegramTurnToCloud({
    uid: params.uid, chatId: params.chatId, botUsername: params.botUsername,
    userText: params.userText, assistantText: finalBody, routedVia: usedVia,
    traces, sources, durationMs: Date.now() - startedAt, outcome: 'succeeded',
  });
}

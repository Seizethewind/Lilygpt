import { extractAndFormatJson, resolveResponseFormat } from '../imageJson/imageJsonHelpers.ts';
import { loadLilyAiProfile } from '../lilyAiProfileStore/lilyAiProfileStore.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { runAgentTurn } from '../runAgentTurn/runAgentTurn.ts';
import { runRouterAgentTurn } from '../runRouterAgentTurn/runRouterAgentTurn.ts';
import type {
  AgentResponseFormat, ServerAttachedDocument, ServerGroundingSource, ServerTraceEvent, ServerWorkspaceProposal,
} from '../serverTypes/serverTypes.ts';
import { syncProviderPools } from '../syncProviderPools/syncProviderPools.ts';
import {
  deleteTelegramMessage, editTelegramMessage, sendTelegramChatAction, sendTelegramReplyChunks,
} from './telegramApiClient.ts';
import { stageTelegramMcpApproval } from './telegramApprovalStore.ts';
import { recallTelegramMemoryContext, syncTelegramTurnToCloud } from './telegramCloudSync.ts';
import { splitTelegramText } from './telegramFormatting.ts';
import { sendTelegramJsonDocument } from './telegramMedia.ts';
import { loadTelegramTurns, saveTelegramTurns } from './telegramStore.ts';

async function deliverReplyWithProgress(params: {
  botToken: string;
  chatId: string;
  progressMessageId?: number;
  markdownText: string;
}): Promise<void> {
  const chunks = splitTelegramText(params.markdownText, 3600);
  if (params.progressMessageId && chunks.length <= 1) {
    const edited = await editTelegramMessage(params.botToken, params.chatId, params.progressMessageId, chunks[0] || params.markdownText);
    if (edited) return;
  }
  if (params.progressMessageId) {
    await deleteTelegramMessage(params.botToken, params.chatId, params.progressMessageId);
  }
  await sendTelegramReplyChunks(params.botToken, params.chatId, params.markdownText);
}

export async function runTelegramAiTurn(params: {
  uid: string;
  chatId: string;
  botToken: string;
  botUsername: string;
  userText: string;
  documents?: ServerAttachedDocument[];
  responseFormat?: AgentResponseFormat;
  progressMessageId?: number;
  onStage?: (stageLabel: string) => void;
}): Promise<{ routedVia: 'router' | 'gemini'; outcome: 'succeeded' | 'failed'; errorDetail?: string }> {
  const startedAt = Date.now();
  const docs = params.documents ?? [];
  const effectiveFormat = resolveResponseFormat(params.userText, docs, params.responseFormat);
  const logUserText = docs.length > 0 ? `[Photo: ${docs[0].name}] ${params.userText}` : params.userText;

  await sendTelegramChatAction(params.botToken, params.chatId, effectiveFormat === 'json' ? 'upload_document' : 'typing');
  await syncProviderPools(params.uid, true);

  const [priorTurns, memoryHint, lilyAiOverrides] = await Promise.all([
    loadTelegramTurns(params.chatId),
    recallTelegramMemoryContext(params.uid, params.userText),
    loadLilyAiProfile(params.uid),
  ]);

  const telegramMemoryContext = memoryHint ? `Recalled Lilygpt Cloud Memories:\n${memoryHint}` : undefined;
  const messages = [
    ...priorTurns.map((t) => ({ role: t.role, content: t.content })),
    { role: 'user' as const, content: params.userText },
  ];

  const routers = manageProviderPools({ mode: 'count', provider: 'router', uid: params.uid }).count;
  const geminis = manageProviderPools({ mode: 'count', provider: 'gemini', uid: params.uid }).count;
  const runners: Array<'router' | 'gemini'> =
    routers > 0 && geminis > 0 ? ['router', 'gemini'] : routers > 0 ? ['router'] : geminis > 0 ? ['gemini'] : [];

  if (runners.length === 0) {
    const errText = 'No Router or Gemini API key is configured in **Settings > Server Env**.';
    await deliverReplyWithProgress({ botToken: params.botToken, chatId: params.chatId, progressMessageId: params.progressMessageId, markdownText: `⚠️ ${errText}` });
    return { routedVia: 'router', outcome: 'failed', errorDetail: errText };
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
      params.onStage?.(docs.length > 0 ? 'Analyzing image & context' : 'Thinking with LilyAi');
      await fn({
        messages,
        documents: docs,
        webSearchEnabled: effectiveFormat !== 'json',
        responseFormat: effectiveFormat,
        channel: 'telegram',
        botUsername: params.botUsername || 'LilyAi',
        lilyAiOverrides,
        memoryContext: telegramMemoryContext,
        userId: params.uid,
        signal: AbortSignal.timeout(90_000),
        onTrace: (ev) => {
          traces.push(ev);
          if (ev.type === 'tool_call' || ev.type === 'search') params.onStage?.(ev.label);
        },
        onDelta: (chunk) => { draft += chunk; },
        onSources: (found) => { sources.splice(0, sources.length, ...found); },
        onProposal: (p) => proposals.push(p),
      });
      replyText = draft.trim();
      break;
    } catch (err) {
      if (draft.trim() || i + 1 >= runners.length) {
        const msg = err instanceof Error ? err.message : 'AI execution failed.';
        await deliverReplyWithProgress({ botToken: params.botToken, chatId: params.chatId, progressMessageId: params.progressMessageId, markdownText: `⚠️ ${msg}` });
        await syncTelegramTurnToCloud({
          uid: params.uid, chatId: params.chatId, botUsername: params.botUsername,
          userText: logUserText, assistantText: msg, routedVia: usedVia,
          traces, sources, durationMs: Date.now() - startedAt, outcome: 'failed', errorDetail: msg,
        });
        return { routedVia: usedVia, outcome: 'failed', errorDetail: msg };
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

  let finalBody: string;
  if (effectiveFormat === 'json') {
    if (params.progressMessageId) await deleteTelegramMessage(params.botToken, params.chatId, params.progressMessageId);
    const jsonOut = extractAndFormatJson(replyText);
    finalBody = jsonOut.previewMarkdown;
    await sendTelegramReplyChunks(params.botToken, params.chatId, finalBody);
    await sendTelegramJsonDocument({
      botToken: params.botToken, chatId: params.chatId, jsonContent: jsonOut.validJson,
      filename: 'image-analysis.json',
      caption: jsonOut.parsedOk ? '📄 Structured JSON extracted from image.' : '⚠️ Wrapped raw model output into valid JSON.',
    }).catch(() => {});
  } else {
    finalBody = [
      replyText || (proposals.length > 0 ? 'Staged action below for your approval:' : 'Done.'),
      ...(sources.length > 0 ? ['', '**Sources:**', ...sources.slice(0, 5).map((s) => `- [${s.title || s.url}](${s.url})`)] : []),
    ].join('\n');
    await deliverReplyWithProgress({ botToken: params.botToken, chatId: params.chatId, progressMessageId: params.progressMessageId, markdownText: finalBody });
  }

  for (const p of proposals) {
    if (p.targetRuntime === 'mcp-action') {
      await stageTelegramMcpApproval({
        uid: params.uid, chatId: params.chatId, botToken: params.botToken,
        serverId: String(p.args.serverId ?? ''), serverLabel: String(p.args.serverLabel ?? 'External MCP'),
        toolName: String(p.args.toolName ?? p.toolName),
        args: (p.args.arguments && typeof p.args.arguments === 'object' ? p.args.arguments : {}) as Record<string, unknown>,
      });
    }
  }

  const now = new Date().toISOString();
  await saveTelegramTurns(params.chatId, [
    ...priorTurns,
    { role: 'user', content: logUserText, createdAt: now },
    { role: 'assistant', content: finalBody, createdAt: now },
  ]);

  await syncTelegramTurnToCloud({
    uid: params.uid, chatId: params.chatId, botUsername: params.botUsername,
    userText: logUserText, assistantText: finalBody, routedVia: usedVia,
    traces, sources, durationMs: Date.now() - startedAt, outcome: 'succeeded',
  });

  return { routedVia: usedVia, outcome: 'succeeded' };
}

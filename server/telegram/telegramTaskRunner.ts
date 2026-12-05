import { resolveResponseFormat, stripJsonCommandPrefix } from '../imageJson/imageJsonHelpers.ts';
import { runTelegramAiTurn } from './telegramAiBridge.ts';
import {
  deleteTelegramMessage,
  editTelegramMessage,
  sendTelegramBotMessage,
  sendTelegramChatAction,
  sendTelegramReplyChunks,
} from './telegramApiClient.ts';
import { runTelegramBotCommand } from './telegramCommandRunner.ts';
import { downloadTelegramImageFromMessage } from './telegramMedia.ts';
import {
  enqueueChatTask,
  isChatQueueBusy,
  type TelegramBackgroundTask,
  type TelegramTaskKind,
  upsertTelegramTask,
} from './telegramTaskStore.ts';

function buildTaskKind(text: string, hasMedia: boolean): TelegramTaskKind {
  if (hasMedia) return /^\/json\b/i.test(text) ? 'image_json' : 'image';
  return text.startsWith('/') ? 'command' : 'chat';
}

function summarizePrompt(text: string, kind: TelegramTaskKind): string {
  const clean = text.trim();
  if (kind === 'image' || kind === 'image_json') {
    const label = kind === 'image_json' ? '[Photo -> JSON]' : '[Photo]';
    return clean ? `${label} ${clean}`.slice(0, 220) : `${label} Image analysis`;
  }
  return clean.slice(0, 220) || 'Telegram prompt';
}

export async function dispatchTelegramBackgroundTask(params: {
  uid: string;
  chatId: string;
  botToken: string;
  botUsername: string;
  updateId?: number;
  text: string;
  message: Parameters<typeof downloadTelegramImageFromMessage>[1];
  hasMedia: boolean;
  waitUntil?: (promise: Promise<unknown>) => void;
}): Promise<{ taskId: string; queued: boolean }> {
  const startedAt = Date.now();
  const kind = buildTaskKind(params.text, params.hasMedia);
  const wasBusy = isChatQueueBusy(params.chatId);
  const taskId = `tg-task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const initialNotice = wasBusy
    ? '🕒 Queued behind your active request…'
    : kind === 'image_json'
      ? '⏳ Reading photo & building JSON…'
      : '⏳ Working on your request…';

  await sendTelegramChatAction(params.botToken, params.chatId, kind === 'image_json' ? 'upload_document' : 'typing');
  const progressMessageId = await sendTelegramBotMessage(params.botToken, params.chatId, initialNotice, initialNotice).catch(() => undefined);

  const now = new Date().toISOString();
  const task: TelegramBackgroundTask = {
    id: taskId,
    uid: params.uid,
    chatId: params.chatId,
    updateId: params.updateId,
    kind,
    status: wasBusy ? 'queued' : 'running',
    stageLabel: wasBusy ? 'Queued behind active prompt' : kind === 'image' || kind === 'image_json' ? 'Downloading image' : 'Starting task',
    promptSummary: summarizePrompt(params.text, kind),
    progressMessageId,
    createdAt: now,
    updatedAt: now,
  };
  await upsertTelegramTask(task);

  const bgPromise = enqueueChatTask(params.chatId, async () => {
    let current: TelegramBackgroundTask = {
      ...task,
      status: 'running',
      stageLabel: 'Running task',
      updatedAt: new Date().toISOString(),
    };
    let lastStageEditAt = 0;
    let settled = false;
    let stageChain = Promise.resolve();
    const heartbeat = setInterval(() => {
      void sendTelegramChatAction(params.botToken, params.chatId, kind === 'image_json' ? 'upload_document' : 'typing');
    }, 4200);

    const updateStage = (stageLabel: string, editProgress = false) => {
      if (settled) return Promise.resolve();
      const job = stageChain
        .catch(() => {})
        .then(async () => {
          if (settled) return;
          current = { ...current, stageLabel, updatedAt: new Date().toISOString() };
          await upsertTelegramTask(current);
          if (!settled && editProgress && progressMessageId && Date.now() - lastStageEditAt > 2400) {
            lastStageEditAt = Date.now();
            await editTelegramMessage(params.botToken, params.chatId, progressMessageId, `⏳ ${stageLabel}…`).catch(() => {});
          }
        });
      stageChain = job;
      return job;
    };

    try {
      if (wasBusy && progressMessageId) {
        await editTelegramMessage(params.botToken, params.chatId, progressMessageId, '⏳ Working on your request…').catch(() => {});
        lastStageEditAt = Date.now();
      }
      await upsertTelegramTask(current);

      if (params.hasMedia) {
        await updateStage('Downloading photo');
        const doc = await downloadTelegramImageFromMessage(params.botToken, params.message);
        if (!doc) throw new Error('No readable image attachment found.');
        const { isJsonCommand, cleanedPrompt } = stripJsonCommandPrefix(params.text);
        const responseFormat = resolveResponseFormat(params.text, [doc], isJsonCommand ? 'json' : undefined);
        const userPrompt = cleanedPrompt || 'Recognize everything in this image: describe the scene, identify notable subjects or objects, and transcribe any visible text.';

        const res = await runTelegramAiTurn({
          uid: params.uid, chatId: params.chatId, botToken: params.botToken, botUsername: params.botUsername,
          userText: userPrompt, documents: [doc], responseFormat, progressMessageId,
          onStage: (label) => { void updateStage(label, true); },
        });
        current = {
          ...current, status: res.outcome === 'failed' ? 'failed' : 'completed',
          routedVia: res.routedVia, errorDetail: res.errorDetail,
          stageLabel: res.outcome === 'failed' ? 'Failed' : 'Completed',
        };
        return;
      }

      if (params.text.startsWith('/')) {
        await updateStage('Running command');
        const cmd = await runTelegramBotCommand({ uid: params.uid, chatId: params.chatId, botToken: params.botToken, text: params.text });
        if (cmd.handled) {
          if (progressMessageId) await deleteTelegramMessage(params.botToken, params.chatId, progressMessageId);
          current = { ...current, status: 'completed', routedVia: 'command', stageLabel: 'Completed' };
          return;
        }
      }

      const res = await runTelegramAiTurn({
        uid: params.uid, chatId: params.chatId, botToken: params.botToken, botUsername: params.botUsername,
        userText: params.text, progressMessageId,
        onStage: (label) => { void updateStage(label, true); },
      });
      current = {
        ...current, status: res.outcome === 'failed' ? 'failed' : 'completed',
        routedVia: res.routedVia, errorDetail: res.errorDetail,
        stageLabel: res.outcome === 'failed' ? 'Failed' : 'Completed',
      };
    } catch (err) {
      const msgText = err instanceof Error ? err.message : 'Telegram task failed.';
      if (progressMessageId) {
        const edited = await editTelegramMessage(params.botToken, params.chatId, progressMessageId, `⚠️ ${msgText}`);
        if (!edited) await sendTelegramReplyChunks(params.botToken, params.chatId, `⚠️ ${msgText}`).catch(() => {});
      } else {
        await sendTelegramReplyChunks(params.botToken, params.chatId, `⚠️ ${msgText}`).catch(() => {});
      }
      current = { ...current, status: 'failed', stageLabel: 'Failed', errorDetail: msgText };
    } finally {
      settled = true;
      clearInterval(heartbeat);
      await stageChain.catch(() => {});
      const finishedAt = new Date().toISOString();
      await upsertTelegramTask({
        ...current,
        durationMs: Math.max(0, Date.now() - startedAt),
        updatedAt: finishedAt,
        completedAt: finishedAt,
      });
    }
  }).catch(() => {});

  params.waitUntil?.(bgPromise);
  return { taskId, queued: wasBusy };
}

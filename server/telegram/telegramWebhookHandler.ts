import type { Request, Response } from 'express';
import { resolveResponseFormat, stripJsonCommandPrefix } from '../imageJson/imageJsonHelpers.ts';
import { runTelegramAiTurn } from './telegramAiBridge.ts';
import { formatTelegramMessages, sendTelegramBotMessage, sendTelegramReplyChunks } from './telegramApiClient.ts';
import { handleTelegramCallbackQuery } from './telegramApprovalStore.ts';
import { runTelegramBotCommand } from './telegramCommandRunner.ts';
import { downloadTelegramImageFromMessage, type TelegramPhotoSize } from './telegramMedia.ts';
import {
  loadTelegramChannel,
  loadTelegramChatRoute,
  loadTelegramPairCode,
  resolveEffectiveTelegramCredentials,
  saveTelegramChannel,
  saveTelegramChatRoute,
} from './telegramStore.ts';

interface TelegramWebhookUpdate {
  message?: {
    text?: string;
    caption?: string;
    photo?: TelegramPhotoSize[];
    document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
    chat?: { id: number | string; username?: string; first_name?: string; title?: string };
    from?: { username?: string; first_name?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: { message_id?: number; chat?: { id: number | string } };
  };
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const max = Math.max(ab.length, bb.length);
  for (let i = 0; i < max; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

function readSecretHeader(req: Request): string {
  const raw = req.headers?.['x-telegram-bot-api-secret-token'];
  return (Array.isArray(raw) ? raw[0] : raw ?? '').trim();
}

export async function handleTelegramWebhookRequest(req: Request, res: Response): Promise<void> {
  if (req.method.toUpperCase() !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const secretHeader = readSecretHeader(req);
  if (!secretHeader) {
    res.status(401).json({ error: 'Missing Telegram webhook secret.' });
    return;
  }

  const update = (req.body ?? {}) as TelegramWebhookUpdate;
  try {
    if (update.callback_query?.id && update.callback_query.message?.chat?.id && update.callback_query.data) {
      const chatId = String(update.callback_query.message.chat.id);
      const route = await loadTelegramChatRoute(chatId);
      if (!route || !timingSafeEqual(secretHeader, route.webhookSecret)) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const creds = await resolveEffectiveTelegramCredentials(route.uid);
      if (creds.botToken) {
        await handleTelegramCallbackQuery({
          botToken: creds.botToken,
          chatId,
          messageId: Number(update.callback_query.message.message_id ?? 0),
          callbackQueryId: update.callback_query.id,
          data: update.callback_query.data,
        });
      }
      res.json({ ok: true });
      return;
    }

    const msg = update.message;
    const chatId = msg?.chat?.id ? String(msg.chat.id) : '';
    const text = (msg?.text ?? msg?.caption ?? '').trim();
    const hasPhoto = Boolean(msg?.photo?.length);
    const imageDocument = msg?.document?.file_id && msg.document.mime_type?.toLowerCase().startsWith('image/')
      ? msg.document
      : undefined;
    if (!chatId || (!text && !hasPhoto && !imageDocument)) {
      res.json({ ok: true });
      return;
    }

    const startMatch = text.match(/^\/start(?:@[A-Za-z0-9_]+)?(?:\s+([A-Za-z0-9_-]+))?/i);
    if (startMatch?.[1]) {
      const pairIdx = await loadTelegramPairCode(startMatch[1]);
      if (pairIdx && timingSafeEqual(secretHeader, pairIdx.webhookSecret)) {
        const existing = await loadTelegramChannel(pairIdx.uid);
        const creds = await resolveEffectiveTelegramCredentials(pairIdx.uid);
        const username = msg?.from?.username || msg?.chat?.username;
        const displayName = msg?.from?.first_name || msg?.chat?.first_name || msg?.chat?.title || '';
        const pairedLabel = username ? `@${username}` : displayName || `Chat ${chatId}`;
        await saveTelegramChannel(pairIdx.uid, {
          ...(existing ?? { botToken: '', botUsername: creds.botUsername, chatId, pairedLabel }),
          chatId, pairedLabel, updatedAt: new Date().toISOString(),
        });
        await saveTelegramChatRoute({ uid: pairIdx.uid, chatId, webhookSecret: pairIdx.webhookSecret, botUsername: creds.botUsername });
        if (creds.botToken) {
          const welcome = formatTelegramMessages({
            kind: 'Notice', title: 'Telegram Two-Way Control Active',
            detail: `Paired with ${pairedLabel}. Send /help or any prompt here to control Lilygpt!`,
            bullets: ['/status · System & MCP overview', '/weather · Forecast lookup', '/mcp tools · External tools'],
          });
          await sendTelegramBotMessage(creds.botToken, chatId, welcome.html, welcome.plain).catch(() => {});
        }
        res.json({ ok: true });
        return;
      }
    }

    const route = await loadTelegramChatRoute(chatId);
    if (!route || !timingSafeEqual(secretHeader, route.webhookSecret)) {
      res.status(403).json({ error: 'Unauthorized Telegram chat.' });
      return;
    }

    const creds = await resolveEffectiveTelegramCredentials(route.uid);
    if (!creds.botToken) {
      res.json({ ok: true });
      return;
    }

    if (hasPhoto || imageDocument) {
      try {
        const doc = await downloadTelegramImageFromMessage(creds.botToken, msg);
        if (!doc) throw new Error('No readable image attachment found.');
        const { isJsonCommand, cleanedPrompt } = stripJsonCommandPrefix(text);
        const responseFormat = resolveResponseFormat(text, [doc], isJsonCommand ? 'json' : undefined);
        const userPrompt = cleanedPrompt || 'Recognize everything in this image: describe the scene, identify notable subjects or objects, and transcribe any visible text.';
        await runTelegramAiTurn({
          uid: route.uid, chatId, botToken: creds.botToken, botUsername: creds.botUsername || route.botUsername,
          userText: userPrompt, documents: [doc], responseFormat,
        });
      } catch (err) {
        const msgText = err instanceof Error ? err.message : 'Could not inspect attached image.';
        await sendTelegramReplyChunks(creds.botToken, chatId, `⚠️ ${msgText}`);
      }
      res.json({ ok: true });
      return;
    }

    if (text.startsWith('/start')) {
      await sendTelegramReplyChunks(
        creds.botToken,
        chatId,
        `👋 **Lilygpt Two-Way Control is active** on @${creds.botUsername || 'LilyAi'}.\nSend any question, photo, or type \`/help\` to see commands.`
      );
      res.json({ ok: true });
      return;
    }

    if (/^\/json(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(text)) {
      await sendTelegramReplyChunks(
        creds.botToken,
        chatId,
        '📷 Attach a photo and put `/json` in the caption (for example: `/json merchant, date, total`) to get a JSON preview + downloadable `.json` file.'
      );
      res.json({ ok: true });
      return;
    }

    if (text.startsWith('/')) {
      const cmd = await runTelegramBotCommand({ uid: route.uid, chatId, botToken: creds.botToken, text });
      if (cmd.handled) {
        res.json({ ok: true });
        return;
      }
    }

    await runTelegramAiTurn({
      uid: route.uid,
      chatId,
      botToken: creds.botToken,
      botUsername: creds.botUsername || route.botUsername,
      userText: text,
    });
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
}

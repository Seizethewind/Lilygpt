import { markdownToTelegramHtml, splitTelegramText } from './telegramFormatting.ts';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const TELEGRAM_FETCH_TIMEOUT_MS = 8000;

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

interface TelegramUpdateItem {
  update_id: number;
  message?: {
    date?: number;
    text?: string;
    chat?: { id: number | string; username?: string; first_name?: string; title?: string };
    from?: { username?: string; first_name?: string };
  };
}

export interface TelegramInlineButton {
  text: string;
  callback_data: string;
}

export function isValidTelegramBotToken(token: string): boolean {
  return /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token.trim());
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function callTelegramMethod<T>(botToken: string, method: string, payload?: Record<string, unknown>): Promise<TelegramApiResponse<T>> {
  const url = `${TELEGRAM_API_BASE}/bot${encodeURIComponent(botToken)}/${method}`;
  const res = await fetch(url, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => null)) as TelegramApiResponse<T> | null;
  if (!data) throw new Error(`Telegram API returned status ${res.status}.`);
  return data;
}

export async function fetchTelegramBotInfo(botToken: string): Promise<{ username: string; firstName: string }> {
  const res = await callTelegramMethod<{ username?: string; first_name?: string }>(botToken, 'getMe');
  if (!res.ok || !res.result?.username) throw new Error(res.description || 'Invalid Telegram bot token.');
  return { username: res.result.username, firstName: res.result.first_name ?? res.result.username };
}

export async function setTelegramWebhook(botToken: string, webhookUrl: string, secretToken: string): Promise<void> {
  const res = await callTelegramMethod(botToken, 'setWebhook', {
    url: webhookUrl,
    secret_token: secretToken,
    allowed_updates: ['message', 'callback_query'],
  });
  if (!res.ok) throw new Error(res.description || 'Telegram failed to register webhook.');
}

export async function deleteTelegramWebhook(botToken: string): Promise<void> {
  const res = await callTelegramMethod(botToken, 'deleteWebhook', { drop_pending_updates: false });
  if (!res.ok) throw new Error(res.description || 'Telegram failed to remove webhook.');
}

export async function sendTelegramChatAction(botToken: string, chatId: string, action = 'typing'): Promise<void> {
  await callTelegramMethod(botToken, 'sendChatAction', { chat_id: chatId, action }).catch(() => {});
}

export async function answerTelegramCallback(botToken: string, callbackQueryId: string, text?: string): Promise<void> {
  await callTelegramMethod(botToken, 'answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    ...(text ? { text: text.slice(0, 180) } : {}),
  }).catch(() => {});
}

export async function editTelegramMessage(botToken: string, chatId: string, messageId: number, markdownText: string): Promise<boolean> {
  const html = markdownToTelegramHtml(markdownText).slice(0, 3950);
  const res = await callTelegramMethod(botToken, 'editMessageText', {
    chat_id: chatId, message_id: messageId, text: html, parse_mode: 'HTML', disable_web_page_preview: true,
  });
  if (res.ok) return true;
  const fallback = await callTelegramMethod(botToken, 'editMessageText', {
    chat_id: chatId, message_id: messageId, text: markdownText.slice(0, 3950), disable_web_page_preview: true,
  }).catch(() => ({ ok: false }));
  return Boolean(fallback.ok);
}

export async function deleteTelegramMessage(botToken: string, chatId: string, messageId: number): Promise<void> {
  await callTelegramMethod(botToken, 'deleteMessage', { chat_id: chatId, message_id: messageId }).catch(() => {});
}

export async function findTelegramStartChat(
  botToken: string,
  pairingCode: string,
  issuedAtMs?: number
): Promise<{ matched: boolean; chatId?: string; pairedLabel?: string }> {
  let updatesRes = await callTelegramMethod<TelegramUpdateItem[]>(botToken, 'getUpdates', {
    offset: -50, limit: 50, allowed_updates: ['message'],
  });
  if (!updatesRes.ok && updatesRes.error_code === 409) {
    await callTelegramMethod(botToken, 'deleteWebhook', { drop_pending_updates: false });
    updatesRes = await callTelegramMethod<TelegramUpdateItem[]>(botToken, 'getUpdates', {
      offset: -50, limit: 50, allowed_updates: ['message'],
    });
  }
  if (!updatesRes.ok || !Array.isArray(updatesRes.result)) {
    throw new Error(updatesRes.description || 'Could not read Telegram bot updates.');
  }
  const targetLower = pairingCode.toLowerCase();
  const minUnixSec = issuedAtMs ? Math.floor(issuedAtMs / 1000) - 60 : 0;
  const matchedUpdate = [...updatesRes.result].reverse().find((item) => {
    const msgDate = item.message?.date ?? 0;
    if (minUnixSec > 0 && msgDate > 0 && msgDate < minUnixSec) return false;
    const text = item.message?.text?.trim() ?? '';
    const match = text.match(/^\/start(?:@[A-Za-z0-9_]+)?\s+([A-Za-z0-9_-]+)/i);
    return Boolean(match && match[1].toLowerCase() === targetLower);
  });
  if (!matchedUpdate?.message?.chat?.id) return { matched: false };
  void callTelegramMethod(botToken, 'getUpdates', { offset: matchedUpdate.update_id + 1, limit: 1 }).catch(() => {});
  const chat = matchedUpdate.message.chat;
  const from = matchedUpdate.message.from;
  const username = from?.username || chat.username;
  const displayName = from?.first_name || chat.first_name || chat.title || '';
  return {
    matched: true,
    chatId: String(chat.id),
    pairedLabel: username ? `@${username}` : displayName || `Chat ${String(chat.id)}`,
  };
}

export function formatTelegramMessages(params: {
  kind: 'Complete' | 'Failed' | 'Notice';
  title: string;
  detail: string;
  bullets?: string[];
}): { html: string; plain: string } {
  const icon = params.kind === 'Failed' ? '⚠️' : params.kind === 'Notice' ? '🔔' : '✅';
  const cleanTitle = params.title.trim();
  const cleanDetail = params.detail.trim();
  const cleanBullets = (params.bullets ?? []).map((b) => b.trim()).filter(Boolean).slice(0, 8);
  const htmlRaw = [
    `${icon} <b>[Lilygpt · ${escapeHtml(params.kind)}]</b> ${escapeHtml(cleanTitle)}`, '', escapeHtml(cleanDetail),
    ...(cleanBullets.length > 0 ? ['', ...cleanBullets.map((b) => `• ${escapeHtml(b)}`)] : []),
  ].join('\n');
  const plainRaw = [
    `${icon} [Lilygpt · ${params.kind}] ${cleanTitle}`, '', cleanDetail,
    ...(cleanBullets.length > 0 ? ['', ...cleanBullets.map((b) => `• ${b}`)] : []),
  ].join('\n');
  return {
    html: htmlRaw.length > 3950 ? `${htmlRaw.slice(0, 3947)}…` : htmlRaw,
    plain: plainRaw.length > 3950 ? `${plainRaw.slice(0, 3947)}…` : plainRaw,
  };
}

export async function sendTelegramBotMessage(
  botToken: string,
  chatId: string,
  htmlText: string,
  plainFallback?: string,
  inlineButtons?: TelegramInlineButton[][]
): Promise<number | undefined> {
  const extra = inlineButtons?.length ? { reply_markup: { inline_keyboard: inlineButtons } } : {};
  const res = await callTelegramMethod<{ message_id?: number }>(botToken, 'sendMessage', {
    chat_id: chatId, text: htmlText, parse_mode: 'HTML', disable_web_page_preview: true, ...extra,
  });
  if (!res.ok && res.error_code === 400 && plainFallback && /parse|entities/i.test(res.description ?? '')) {
    const fallbackRes = await callTelegramMethod<{ message_id?: number }>(botToken, 'sendMessage', {
      chat_id: chatId, text: plainFallback, disable_web_page_preview: true, ...extra,
    });
    if (fallbackRes.ok) return fallbackRes.result?.message_id;
  }
  if (!res.ok) throw new Error(res.description || 'Telegram failed to deliver the message.');
  return res.result?.message_id;
}

export async function sendTelegramReplyChunks(
  botToken: string,
  chatId: string,
  markdownText: string,
  inlineButtons?: TelegramInlineButton[][]
): Promise<void> {
  const chunks = splitTelegramText(markdownText, 3600);
  const list = chunks.length > 0 ? chunks : ['(Empty response)'];
  for (let i = 0; i < list.length; i++) {
    const isLast = i === list.length - 1;
    const html = markdownToTelegramHtml(list[i]);
    await sendTelegramBotMessage(botToken, chatId, html, list[i], isLast ? inlineButtons : undefined);
  }
}

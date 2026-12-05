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

export function isValidTelegramBotToken(token: string): boolean {
  return /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token.trim());
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function callTelegramMethod<T>(
  botToken: string,
  method: string,
  payload?: Record<string, unknown>
): Promise<TelegramApiResponse<T>> {
  const url = `${TELEGRAM_API_BASE}/bot${encodeURIComponent(botToken)}/${method}`;
  const res = await fetch(url, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => null)) as TelegramApiResponse<T> | null;
  if (!data) {
    throw new Error(`Telegram API returned status ${res.status}.`);
  }
  return data;
}

export async function fetchTelegramBotInfo(botToken: string): Promise<{ username: string; firstName: string }> {
  const res = await callTelegramMethod<{ username?: string; first_name?: string }>(botToken, 'getMe');
  if (!res.ok || !res.result?.username) {
    throw new Error(res.description || 'Invalid Telegram bot token.');
  }
  return {
    username: res.result.username,
    firstName: res.result.first_name ?? res.result.username,
  };
}

export async function findTelegramStartChat(
  botToken: string,
  pairingCode: string,
  issuedAtMs?: number
): Promise<{ matched: boolean; chatId?: string; pairedLabel?: string }> {
  let updatesRes = await callTelegramMethod<TelegramUpdateItem[]>(botToken, 'getUpdates', {
    offset: -50,
    limit: 50,
    allowed_updates: ['message'],
  });

  if (!updatesRes.ok && updatesRes.error_code === 409) {
    await callTelegramMethod(botToken, 'deleteWebhook', { drop_pending_updates: false });
    updatesRes = await callTelegramMethod<TelegramUpdateItem[]>(botToken, 'getUpdates', {
      offset: -50,
      limit: 50,
      allowed_updates: ['message'],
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

  if (!matchedUpdate?.message?.chat?.id) {
    return { matched: false };
  }

  void callTelegramMethod(botToken, 'getUpdates', {
    offset: matchedUpdate.update_id + 1,
    limit: 1,
  }).catch(() => {});

  const chat = matchedUpdate.message.chat;
  const from = matchedUpdate.message.from;
  const username = from?.username || chat.username;
  const displayName = from?.first_name || chat.first_name || chat.title || '';
  const pairedLabel = username ? `@${username}` : displayName || `Chat ${String(chat.id)}`;

  return {
    matched: true,
    chatId: String(chat.id),
    pairedLabel,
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

  const htmlHeader = `${icon} <b>[Lilygpt · ${escapeHtml(params.kind)}]</b> ${escapeHtml(cleanTitle)}`;
  const htmlBullets = cleanBullets.map((b) => `• ${escapeHtml(b)}`);
  const htmlRaw = [htmlHeader, '', escapeHtml(cleanDetail), ...(htmlBullets.length > 0 ? ['', ...htmlBullets] : [])].join('\n');

  const plainHeader = `${icon} [Lilygpt · ${params.kind}] ${cleanTitle}`;
  const plainBullets = cleanBullets.map((b) => `• ${b}`);
  const plainRaw = [plainHeader, '', cleanDetail, ...(plainBullets.length > 0 ? ['', ...plainBullets] : [])].join('\n');

  return {
    html: htmlRaw.length > 3950 ? `${htmlRaw.slice(0, 3947)}…` : htmlRaw,
    plain: plainRaw.length > 3950 ? `${plainRaw.slice(0, 3947)}…` : plainRaw,
  };
}

export async function sendTelegramBotMessage(
  botToken: string,
  chatId: string,
  htmlText: string,
  plainFallback?: string
): Promise<void> {
  const res = await callTelegramMethod(botToken, 'sendMessage', {
    chat_id: chatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });

  if (!res.ok && res.error_code === 400 && plainFallback && /parse|entities/i.test(res.description ?? '')) {
    const fallbackRes = await callTelegramMethod(botToken, 'sendMessage', {
      chat_id: chatId,
      text: plainFallback,
      disable_web_page_preview: true,
    });
    if (fallbackRes.ok) return;
  }

  if (!res.ok) {
    throw new Error(res.description || 'Telegram failed to deliver the notification.');
  }
}

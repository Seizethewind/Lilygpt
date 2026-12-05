import type { Request, Response } from 'express';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import {
  deleteTelegramWebhook,
  fetchTelegramBotInfo,
  findTelegramStartChat,
  formatTelegramMessages,
  isValidTelegramBotToken,
  sendTelegramBotMessage,
  setTelegramWebhook,
} from './telegramApiClient.ts';
import {
  clearTelegramChatRoute,
  maskTelegramToken,
  resolveEffectiveTelegramCredentials,
  saveTelegramChannel,
  saveTelegramChatRoute,
  saveTelegramPairCode,
} from './telegramStore.ts';
import { handleTelegramTasksRequest } from './telegramTaskHandler.ts';

const PAIRING_TTL_MS = 10 * 60 * 1000;

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildDeepLink(botUsername: string, code?: string, expiresAt?: number): string {
  if (!botUsername || !code || !expiresAt || expiresAt <= Date.now()) return '';
  return `https://t.me/${encodeURIComponent(botUsername)}?start=${encodeURIComponent(code)}`;
}

function resolvePublicOrigin(req: Request, bodyOrigin?: string): string {
  const fromBody = typeof bodyOrigin === 'string' ? bodyOrigin.trim().replace(/\/+$/, '') : '';
  if (/^https:\/\//i.test(fromBody)) return fromBody;
  const host = (req.headers?.['x-forwarded-host'] || req.headers?.host) as string | undefined;
  if (host && !/localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(host)) return `https://${host}`;
  return '';
}

export async function handleTelegramNotificationRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;
  const action = typeof req.params?.action === 'string' ? req.params.action : 'status';
  const method = req.method.toUpperCase();

  try {
    if (action === 'tasks') return await handleTelegramTasksRequest(user.uid, req, res);

    if (method === 'GET' && action === 'status') {
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      let botUsername = creds.botUsername;
      if (creds.botToken && !botUsername) {
        try { botUsername = (await fetchTelegramBotInfo(creds.botToken)).username; } catch { /* ignore */ }
      }
      const pendingActive = Boolean(creds.stored?.pendingCode && creds.stored?.pendingExpiresAt && creds.stored.pendingExpiresAt > Date.now());
      res.json({
        botConfigured: Boolean(creds.botToken), botSource: creds.botSource, botUsername,
        maskedToken: maskTelegramToken(creds.botToken), paired: Boolean(creds.botToken && creds.chatId),
        pairedLabel: creds.pairedLabel, hasPendingPair: pendingActive,
        webhookEnabled: Boolean(creds.stored?.webhookEnabled), webhookUrl: creds.stored?.webhookUrl ?? '',
        deepLink: pendingActive ? buildDeepLink(botUsername, creds.stored?.pendingCode, creds.stored?.pendingExpiresAt) : '',
      });
      return;
    }

    if (method === 'POST' && action === 'connect') {
      const body = (req.body ?? {}) as { botToken?: string };
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      const tokenToUse = (typeof body.botToken === 'string' ? body.botToken.trim() : '') || creds.botToken;
      if (!tokenToUse) { res.status(400).json({ error: 'Enter a Telegram BotFather token first.' }); return; }
      if (!isValidTelegramBotToken(tokenToUse)) { res.status(400).json({ error: 'BotFather token format looks invalid.' }); return; }

      const botInfo = await fetchTelegramBotInfo(tokenToUse);
      const pendingCode = randomHex(12);
      const pendingExpiresAt = Date.now() + PAIRING_TTL_MS;
      const sameBot = Boolean(creds.botToken && tokenToUse === creds.botToken);
      const webhookSecret = creds.stored?.webhookSecret || randomHex(20);
      const keepChat = sameBot ? creds.chatId : '';
      const keepLabel = sameBot ? creds.pairedLabel : '';

      await saveTelegramChannel(user.uid, {
        ...(creds.stored ?? {}),
        botToken: sameBot && creds.botSource === 'environment' ? '' : tokenToUse,
        botUsername: botInfo.username, chatId: keepChat, pairedLabel: keepLabel,
        pendingCode, pendingExpiresAt, webhookSecret, updatedAt: new Date().toISOString(),
      });
      await saveTelegramPairCode(pendingCode, { uid: user.uid, webhookSecret, expiresAt: pendingExpiresAt });
      if (keepChat) {
        await saveTelegramChatRoute({ uid: user.uid, chatId: keepChat, webhookSecret, botUsername: botInfo.username });
      }
      res.json({
        botConfigured: true, botSource: sameBot ? creds.botSource : 'stored', botUsername: botInfo.username,
        maskedToken: maskTelegramToken(tokenToUse), paired: Boolean(keepChat), pairedLabel: keepLabel,
        hasPendingPair: true, webhookEnabled: Boolean(creds.stored?.webhookEnabled), webhookUrl: creds.stored?.webhookUrl ?? '',
        deepLink: buildDeepLink(botInfo.username, pendingCode, pendingExpiresAt),
      });
      return;
    }

    if (method === 'POST' && action === 'pair') {
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      if (!creds.botToken) { res.status(400).json({ error: 'Connect a Telegram Bot token first.' }); return; }
      if (creds.chatId && creds.stored?.webhookEnabled) {
        res.json({ paired: true, botUsername: creds.botUsername, pairedLabel: creds.pairedLabel });
        return;
      }
      const pendingCode = creds.stored?.pendingCode;
      const expiresAt = creds.stored?.pendingExpiresAt ?? 0;
      if (!pendingCode || expiresAt <= Date.now()) {
        res.status(400).json({ error: 'Pairing code expired. Click Connect Bot to generate a new /start link.' });
        return;
      }
      const match = await findTelegramStartChat(creds.botToken, pendingCode, expiresAt - PAIRING_TTL_MS);
      if (!match.matched || !match.chatId) { res.json({ paired: false, pending: true }); return; }

      const webhookSecret = creds.stored?.webhookSecret || randomHex(20);
      await saveTelegramChannel(user.uid, {
        ...(creds.stored ?? {}),
        botToken: creds.stored?.botToken ?? '', botUsername: creds.botUsername,
        chatId: match.chatId, pairedLabel: match.pairedLabel ?? `Chat ${match.chatId}`,
        webhookSecret, updatedAt: new Date().toISOString(),
      });
      await saveTelegramChatRoute({ uid: user.uid, chatId: match.chatId, webhookSecret, botUsername: creds.botUsername });

      const welcome = formatTelegramMessages({
        kind: 'Notice', title: 'Telegram Connected',
        detail: `Lilygpt notifications are now paired with ${match.pairedLabel ?? 'your Telegram'}!`,
        bullets: ['Daily Agenda & Unread Mail', 'Daily Weather Forecast', 'Chat & Task Alerts'],
      });
      await sendTelegramBotMessage(creds.botToken, match.chatId, welcome.html, welcome.plain).catch(() => {});
      res.json({ paired: true, botUsername: creds.botUsername, pairedLabel: match.pairedLabel ?? `Chat ${match.chatId}` });
      return;
    }

    if (method === 'POST' && action === 'webhook') {
      const body = (req.body ?? {}) as { origin?: string };
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      if (!creds.botToken || !creds.chatId) { res.status(400).json({ error: 'Pair your Telegram bot before enabling Two-Way Control.' }); return; }
      const origin = resolvePublicOrigin(req, body.origin);
      if (!origin) { res.status(400).json({ error: 'Two-Way Telegram webhook requires a public HTTPS URL (deploy to Workers or open your HTTPS app URL).' }); return; }
      const webhookUrl = `${origin}/api/telegram/webhook`;
      const webhookSecret = creds.stored?.webhookSecret || randomHex(20);
      await setTelegramWebhook(creds.botToken, webhookUrl, webhookSecret);
      await saveTelegramChannel(user.uid, {
        ...(creds.stored ?? { botToken: '', botUsername: creds.botUsername, chatId: creds.chatId, pairedLabel: creds.pairedLabel }),
        webhookEnabled: true, webhookUrl, webhookSecret, updatedAt: new Date().toISOString(),
      });
      await saveTelegramChatRoute({ uid: user.uid, chatId: creds.chatId, webhookSecret, botUsername: creds.botUsername });
      res.json({ webhookEnabled: true, webhookUrl });
      return;
    }

    if ((method === 'DELETE' && action === 'webhook') || (method === 'POST' && action === 'webhook-off')) {
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      if (creds.botToken) await deleteTelegramWebhook(creds.botToken).catch(() => {});
      if (creds.stored) {
        await saveTelegramChannel(user.uid, { ...creds.stored, webhookEnabled: false, webhookUrl: '', updatedAt: new Date().toISOString() });
      }
      res.json({ webhookEnabled: false, webhookUrl: '' });
      return;
    }

    if (method === 'POST' && action === 'send') {
      const body = (req.body ?? {}) as { kind?: 'Complete' | 'Failed' | 'Notice'; title?: string; detail?: string; bullets?: string[] };
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      if (!creds.botToken || !creds.chatId) { res.status(400).json({ error: 'Telegram is not paired yet.' }); return; }
      const kind = body.kind === 'Failed' || body.kind === 'Notice' ? body.kind : 'Complete';
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Lilygpt Update';
      const detail = typeof body.detail === 'string' && body.detail.trim() ? body.detail.trim() : 'Notification from Lilygpt.';
      const bullets = Array.isArray(body.bullets) ? body.bullets.map(String) : [];
      const formatted = formatTelegramMessages({ kind, title, detail, bullets });
      await sendTelegramBotMessage(creds.botToken, creds.chatId, formatted.html, formatted.plain);
      res.json({ sent: true });
      return;
    }

    if (method === 'DELETE' || (method === 'POST' && action === 'disconnect')) {
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      if (creds.botToken && creds.stored?.webhookEnabled) await deleteTelegramWebhook(creds.botToken).catch(() => {});
      if (creds.chatId) await clearTelegramChatRoute(creds.chatId);
      await saveTelegramChannel(user.uid, {
        botToken: creds.stored?.botToken ?? '', botUsername: creds.botUsername,
        chatId: '', pairedLabel: '', webhookEnabled: false, webhookUrl: '',
        webhookSecret: creds.stored?.webhookSecret, updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true, paired: false, webhookEnabled: false });
      return;
    }

    res.status(404).json({ error: 'Telegram notification action not found.' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Telegram request failed.' });
  }
}

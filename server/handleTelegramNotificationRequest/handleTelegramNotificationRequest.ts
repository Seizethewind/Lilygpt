import type { Request, Response } from 'express';
import { requireFirebaseUser } from '../requireFirebaseUser/requireFirebaseUser.ts';
import {
  fetchTelegramBotInfo,
  findTelegramStartChat,
  formatTelegramMessages,
  isValidTelegramBotToken,
  sendTelegramBotMessage,
} from '../telegramApiClient/telegramApiClient.ts';
import {
  maskTelegramToken,
  resolveEffectiveTelegramCredentials,
  saveTelegramChannel,
} from '../telegramStore/telegramStore.ts';

const PAIRING_TTL_MS = 10 * 60 * 1000;

function generatePairingCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildDeepLink(botUsername: string, pendingCode?: string, pendingExpiresAt?: number): string {
  if (!botUsername || !pendingCode || !pendingExpiresAt || pendingExpiresAt <= Date.now()) return '';
  return `https://t.me/${encodeURIComponent(botUsername)}?start=${encodeURIComponent(pendingCode)}`;
}

export async function handleTelegramNotificationRequest(req: Request, res: Response): Promise<void> {
  const user = await requireFirebaseUser(req, res);
  if (!user) return;

  const action = typeof req.params?.action === 'string' ? req.params.action : 'status';
  const method = req.method.toUpperCase();

  try {
    if (method === 'GET' && action === 'status') {
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      let botUsername = creds.botUsername;
      if (creds.botToken && !botUsername) {
        try {
          const info = await fetchTelegramBotInfo(creds.botToken);
          botUsername = info.username;
        } catch {
          // Leave botUsername empty if transient lookup fails
        }
      }
      const pendingActive = Boolean(
        creds.stored?.pendingCode &&
          creds.stored?.pendingExpiresAt &&
          creds.stored.pendingExpiresAt > Date.now()
      );
      res.json({
        botConfigured: Boolean(creds.botToken),
        botSource: creds.botSource,
        botUsername,
        maskedToken: maskTelegramToken(creds.botToken),
        paired: Boolean(creds.botToken && creds.chatId),
        pairedLabel: creds.pairedLabel,
        hasPendingPair: pendingActive,
        deepLink: pendingActive
          ? buildDeepLink(botUsername, creds.stored?.pendingCode, creds.stored?.pendingExpiresAt)
          : '',
      });
      return;
    }

    if (method === 'POST' && action === 'connect') {
      const body = (req.body ?? {}) as { botToken?: string };
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      const suppliedToken = typeof body.botToken === 'string' ? body.botToken.trim() : '';
      const tokenToUse = suppliedToken || creds.botToken;

      if (!tokenToUse) {
        res.status(400).json({ error: 'Enter a Telegram BotFather token first.' });
        return;
      }
      if (!isValidTelegramBotToken(tokenToUse)) {
        res.status(400).json({ error: 'BotFather token format looks invalid (expected digits:token).' });
        return;
      }

      const botInfo = await fetchTelegramBotInfo(tokenToUse);
      const pendingCode = generatePairingCode();
      const pendingExpiresAt = Date.now() + PAIRING_TTL_MS;
      const sameBotToken = Boolean(creds.botToken && tokenToUse === creds.botToken);
      const keepChat = sameBotToken ? creds.chatId : '';
      const keepLabel = sameBotToken ? creds.pairedLabel : '';

      await saveTelegramChannel(user.uid, {
        botToken: sameBotToken && creds.botSource === 'environment' ? '' : tokenToUse,
        botUsername: botInfo.username,
        chatId: keepChat,
        pairedLabel: keepLabel,
        pendingCode,
        pendingExpiresAt,
        updatedAt: new Date().toISOString(),
      });

      res.json({
        botConfigured: true,
        botSource: sameBotToken ? creds.botSource : 'stored',
        botUsername: botInfo.username,
        maskedToken: maskTelegramToken(tokenToUse),
        paired: Boolean(keepChat),
        pairedLabel: keepLabel,
        hasPendingPair: true,
        deepLink: buildDeepLink(botInfo.username, pendingCode, pendingExpiresAt),
      });
      return;
    }

    if (method === 'POST' && action === 'pair') {
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      if (!creds.botToken) {
        res.status(400).json({ error: 'Connect a Telegram Bot token first.' });
        return;
      }
      const pendingCode = creds.stored?.pendingCode;
      const expiresAt = creds.stored?.pendingExpiresAt ?? 0;
      if (!pendingCode || expiresAt <= Date.now()) {
        res.status(400).json({ error: 'Pairing code expired. Click Connect Bot to generate a new /start link.' });
        return;
      }

      const match = await findTelegramStartChat(creds.botToken, pendingCode, expiresAt - PAIRING_TTL_MS);
      if (!match.matched || !match.chatId) {
        res.json({ paired: false, pending: true });
        return;
      }

      await saveTelegramChannel(user.uid, {
        botToken: creds.stored?.botToken ?? '',
        botUsername: creds.botUsername,
        chatId: match.chatId,
        pairedLabel: match.pairedLabel ?? `Chat ${match.chatId}`,
        updatedAt: new Date().toISOString(),
      });

      const welcome = formatTelegramMessages({
        kind: 'Notice',
        title: 'Telegram Connected',
        detail: `Lilygpt notifications are now paired with ${match.pairedLabel ?? 'your Telegram'}!`,
        bullets: ['Daily Agenda & Unread Mail', 'Daily Weather Forecast', 'Chat & Task Alerts'],
      });
      await sendTelegramBotMessage(creds.botToken, match.chatId, welcome.html, welcome.plain).catch(() => {});

      res.json({
        paired: true,
        botUsername: creds.botUsername,
        pairedLabel: match.pairedLabel ?? `Chat ${match.chatId}`,
      });
      return;
    }

    if (method === 'POST' && action === 'send') {
      const body = (req.body ?? {}) as {
        kind?: 'Complete' | 'Failed' | 'Notice';
        title?: string;
        detail?: string;
        bullets?: string[];
      };
      const creds = await resolveEffectiveTelegramCredentials(user.uid);
      if (!creds.botToken || !creds.chatId) {
        res.status(400).json({ error: 'Telegram is not paired yet.' });
        return;
      }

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
      await saveTelegramChannel(user.uid, {
        botToken: creds.stored?.botToken ?? '',
        botUsername: creds.botUsername,
        chatId: '',
        pairedLabel: '',
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true, paired: false });
      return;
    }

    res.status(404).json({ error: 'Telegram notification action not found.' });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Telegram notification request failed.',
    });
  }
}

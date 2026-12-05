import { fetchTelegramBotInfo } from './telegramApiClient.ts';
import { resolveEffectiveTelegramCredentials } from './telegramStore.ts';

export async function executeTelegramStatusTool(
  userId: string | null | undefined
): Promise<{ output: Record<string, unknown>; summary: string }> {
  const uid = typeof userId === 'string' ? userId.trim() : '';
  if (!uid) {
    return {
      output: {
        configured: false,
        botConfigured: false,
        paired: false,
        webhookEnabled: false,
        botSource: 'none',
        botUsername: '',
        pairedLabel: '',
        hasPendingPair: false,
        message: 'No signed-in user or MCP owner UID is linked for Telegram status.',
      },
      summary: 'Telegram status unavailable (no user linked)',
    };
  }

  const creds = await resolveEffectiveTelegramCredentials(uid);
  let botUsername = creds.botUsername;
  if (creds.botToken && !botUsername) {
    try {
      const info = await fetchTelegramBotInfo(creds.botToken);
      botUsername = info.username;
    } catch {
      // Best-effort lookup; preserve stored pairing metadata if Telegram API fails.
    }
  }

  const pendingActive = Boolean(
    creds.stored?.pendingCode &&
      creds.stored?.pendingExpiresAt &&
      creds.stored.pendingExpiresAt > Date.now()
  );
  const botConfigured = Boolean(creds.botToken);
  const paired = Boolean(creds.botToken && creds.chatId);
  const webhookEnabled = Boolean(creds.stored?.webhookEnabled);

  const output: Record<string, unknown> = {
    configured: botConfigured,
    botConfigured,
    botSource: creds.botSource,
    botUsername: botUsername ? `@${botUsername.replace(/^@/, '')}` : '',
    paired,
    pairedLabel: creds.pairedLabel || '',
    hasPendingPair: pendingActive,
    webhookEnabled,
    ...(paired
      ? {}
      : {
          setupHint: botConfigured
            ? 'Bot token is saved, but chat pairing is incomplete. Open Settings > Notifications to finish /start.'
            : 'Telegram is not paired yet. Add a BotFather token under Settings > Notifications.',
        }),
  };

  const summary = paired
    ? `Telegram paired (${output.botUsername || 'bot'} -> ${creds.pairedLabel || 'chat'}${webhookEnabled ? ' · Two-Way' : ''})`
    : botConfigured
      ? 'Telegram bot configured, awaiting /start pairing'
      : 'Telegram not configured';

  return { output, summary };
}

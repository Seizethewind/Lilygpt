import { providerPoolState } from '../providerPoolState/providerPoolState.ts';

export interface StoredTelegramChannel {
  botToken: string;
  botUsername: string;
  chatId: string;
  pairedLabel: string;
  pendingCode?: string;
  pendingExpiresAt?: number;
  updatedAt: string;
}

const MEMORY_CHANNELS = new Map<string, StoredTelegramChannel>();

function kvKey(uid: string): string {
  return `telegram-channel-v1:${uid}`;
}

export function maskTelegramToken(token: string): string {
  const clean = token.trim();
  if (!clean) return '';
  if (clean.length <= 10) return '••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function readEnvTelegramDefaults(): { botToken: string; chatId: string } {
  return {
    botToken: (process.env.TELEGRAM_BOT_TOKEN ?? '').trim(),
    chatId: (process.env.TELEGRAM_CHAT_ID ?? '').trim(),
  };
}

export async function loadTelegramChannel(uid: string): Promise<StoredTelegramChannel | null> {
  const kv = providerPoolState.kv;
  if (kv) {
    try {
      const raw = await kv.get(kvKey(uid), 'json');
      if (raw && typeof raw === 'object') {
        const record = raw as Partial<StoredTelegramChannel>;
        return {
          botToken: typeof record.botToken === 'string' ? record.botToken : '',
          botUsername: typeof record.botUsername === 'string' ? record.botUsername : '',
          chatId: typeof record.chatId === 'string' ? record.chatId : '',
          pairedLabel: typeof record.pairedLabel === 'string' ? record.pairedLabel : '',
          pendingCode: typeof record.pendingCode === 'string' ? record.pendingCode : undefined,
          pendingExpiresAt: typeof record.pendingExpiresAt === 'number' ? record.pendingExpiresAt : undefined,
          updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
        };
      }
    } catch {
      // Fall back to in-memory copy when KV read fails
    }
  }
  return MEMORY_CHANNELS.get(uid) ?? null;
}

export async function saveTelegramChannel(uid: string, channel: StoredTelegramChannel): Promise<void> {
  MEMORY_CHANNELS.set(uid, channel);
  const kv = providerPoolState.kv;
  if (kv) {
    await kv.put(kvKey(uid), JSON.stringify(channel));
  }
}

export async function resolveEffectiveTelegramCredentials(uid: string): Promise<{
  stored: StoredTelegramChannel | null;
  botToken: string;
  botSource: 'stored' | 'environment' | 'none';
  chatId: string;
  botUsername: string;
  pairedLabel: string;
}> {
  const stored = await loadTelegramChannel(uid);
  const envDefaults = readEnvTelegramDefaults();
  const storedToken = stored?.botToken?.trim() ?? '';
  const botToken = storedToken || envDefaults.botToken;
  const botSource = storedToken ? 'stored' : envDefaults.botToken ? 'environment' : 'none';
  const chatId = (stored?.chatId?.trim() ?? '') || (botSource === 'environment' ? envDefaults.chatId : '');
  return {
    stored,
    botToken,
    botSource,
    chatId,
    botUsername: stored?.botUsername ?? '',
    pairedLabel: stored?.pairedLabel || (chatId ? `Chat ${chatId}` : ''),
  };
}

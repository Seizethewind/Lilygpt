import { providerPoolState } from '../providerPoolState/providerPoolState.ts';

export interface StoredTelegramChannel {
  botToken: string;
  botUsername: string;
  chatId: string;
  pairedLabel: string;
  pendingCode?: string;
  pendingExpiresAt?: number;
  webhookEnabled?: boolean;
  webhookUrl?: string;
  webhookSecret?: string;
  updatedAt: string;
}

export interface TelegramChatRoute {
  uid: string;
  chatId: string;
  webhookSecret: string;
  botUsername: string;
}

export interface TelegramPairCodeIndex {
  uid: string;
  webhookSecret: string;
  expiresAt: number;
}

export interface TelegramTurnItem {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

const MEMORY_CHANNELS = new Map<string, StoredTelegramChannel>();
const MEMORY_ROUTES = new Map<string, TelegramChatRoute>();
const MEMORY_PAIR_CODES = new Map<string, TelegramPairCodeIndex>();
const MEMORY_TURNS = new Map<string, TelegramTurnItem[]>();

const kvKey = (uid: string) => `telegram-channel-v1:${uid}`;
const routeKey = (chatId: string) => `telegram-chat-route-v1:${chatId}`;
const pairCodeKey = (code: string) => `telegram-pair-code-v1:${code.toLowerCase()}`;
const turnsKey = (chatId: string) => `telegram-turns-v1:${chatId}`;

export function maskTelegramToken(token: string): string {
  const clean = token.trim();
  if (!clean) return '';
  return clean.length <= 10 ? '••••' : `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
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
        const r = raw as Partial<StoredTelegramChannel>;
        return {
          botToken: typeof r.botToken === 'string' ? r.botToken : '',
          botUsername: typeof r.botUsername === 'string' ? r.botUsername : '',
          chatId: typeof r.chatId === 'string' ? r.chatId : '',
          pairedLabel: typeof r.pairedLabel === 'string' ? r.pairedLabel : '',
          pendingCode: typeof r.pendingCode === 'string' ? r.pendingCode : undefined,
          pendingExpiresAt: typeof r.pendingExpiresAt === 'number' ? r.pendingExpiresAt : undefined,
          webhookEnabled: Boolean(r.webhookEnabled),
          webhookUrl: typeof r.webhookUrl === 'string' ? r.webhookUrl : undefined,
          webhookSecret: typeof r.webhookSecret === 'string' ? r.webhookSecret : undefined,
          updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
        };
      }
    } catch {
      // Fallback to in-memory copy when KV read fails.
    }
  }
  return MEMORY_CHANNELS.get(uid) ?? null;
}

export async function saveTelegramChannel(uid: string, channel: StoredTelegramChannel): Promise<void> {
  MEMORY_CHANNELS.set(uid, channel);
  const kv = providerPoolState.kv;
  if (kv) await kv.put(kvKey(uid), JSON.stringify(channel));
}

export async function saveTelegramChatRoute(route: TelegramChatRoute): Promise<void> {
  MEMORY_ROUTES.set(route.chatId, route);
  const kv = providerPoolState.kv;
  if (kv) await kv.put(routeKey(route.chatId), JSON.stringify(route));
}

export async function loadTelegramChatRoute(chatId: string): Promise<TelegramChatRoute | null> {
  const kv = providerPoolState.kv;
  if (kv) {
    try {
      const raw = await kv.get(routeKey(chatId), 'json');
      if (raw && typeof raw === 'object') {
        const r = raw as Partial<TelegramChatRoute>;
        if (r.uid && r.chatId && r.webhookSecret) {
          return {
            uid: r.uid,
            chatId: r.chatId,
            webhookSecret: r.webhookSecret,
            botUsername: typeof r.botUsername === 'string' ? r.botUsername : '',
          };
        }
      }
    } catch {
      // Fallback to memory.
    }
  }
  return MEMORY_ROUTES.get(chatId) ?? null;
}

export async function clearTelegramChatRoute(chatId: string): Promise<void> {
  if (!chatId) return;
  MEMORY_ROUTES.delete(chatId);
  const kv = providerPoolState.kv;
  if (!kv) return;
  if (kv.delete) await kv.delete(routeKey(chatId)).catch(() => {});
  else await kv.put(routeKey(chatId), JSON.stringify({})).catch(() => {});
}

export async function saveTelegramPairCode(code: string, data: TelegramPairCodeIndex): Promise<void> {
  MEMORY_PAIR_CODES.set(code.toLowerCase(), data);
  const kv = providerPoolState.kv;
  if (kv) await kv.put(pairCodeKey(code), JSON.stringify(data));
}

export async function loadTelegramPairCode(code: string): Promise<TelegramPairCodeIndex | null> {
  const key = code.toLowerCase();
  const kv = providerPoolState.kv;
  if (kv) {
    try {
      const raw = await kv.get(pairCodeKey(key), 'json');
      if (raw && typeof raw === 'object') {
        const r = raw as Partial<TelegramPairCodeIndex>;
        if (r.uid && r.webhookSecret && typeof r.expiresAt === 'number' && r.expiresAt > Date.now()) {
          return { uid: r.uid, webhookSecret: r.webhookSecret, expiresAt: r.expiresAt };
        }
      }
    } catch {
      // Fallback to memory.
    }
  }
  const mem = MEMORY_PAIR_CODES.get(key);
  return mem && mem.expiresAt > Date.now() ? mem : null;
}

export async function loadTelegramTurns(chatId: string): Promise<TelegramTurnItem[]> {
  const kv = providerPoolState.kv;
  if (kv) {
    try {
      const raw = await kv.get(turnsKey(chatId), 'json');
      if (Array.isArray(raw)) return raw as TelegramTurnItem[];
    } catch {
      // Fallback to memory.
    }
  }
  return MEMORY_TURNS.get(chatId) ?? [];
}

export async function saveTelegramTurns(chatId: string, turns: TelegramTurnItem[]): Promise<void> {
  const capped = turns.slice(-10);
  MEMORY_TURNS.set(chatId, capped);
  const kv = providerPoolState.kv;
  if (kv) await kv.put(turnsKey(chatId), JSON.stringify(capped));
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

import type { InboundMcpStatusView } from '../mcpTypes/mcpTypes.ts';
import { providerPoolState } from '../providerPoolState/providerPoolState.ts';

const MCP_INBOUND_AUTH_KEY = 'mcp-inbound-auth-v1';
const CACHE_TTL_MS = 60_000;

interface StoredInboundAuth {
  token: string;
  ownerUid: string;
  updatedAt: string;
}

const inboundAuthState: {
  stored: StoredInboundAuth | null;
  loadedAt: number;
} = {
  stored: null,
  loadedAt: 0,
};

function maskToken(token: string): string {
  if (!token) return 'Not set';
  return token.length > 6 ? `••••${token.slice(-6)}` : '••••';
}

const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

function cleanSecret(raw: string): string {
  return raw.replace(INVISIBLE_CHARS_RE, '').trim();
}

function normalizeStored(raw: unknown): StoredInboundAuth | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const token = typeof rec.token === 'string' ? cleanSecret(rec.token) : '';
  if (!token) return null;
  return {
    token,
    ownerUid: typeof rec.ownerUid === 'string' ? rec.ownerUid.trim() : '',
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
  };
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export async function syncInboundMcpAuth(force = false): Promise<void> {
  const kv = providerPoolState.kv;
  if (!kv) return;
  if (!force && Date.now() - inboundAuthState.loadedAt < CACHE_TTL_MS) return;
  try {
    const raw = await kv.get(MCP_INBOUND_AUTH_KEY, 'json');
    inboundAuthState.stored = normalizeStored(raw);
    inboundAuthState.loadedAt = Date.now();
  } catch {
    // Keep last known auth state if KV is briefly unavailable.
  }
}

function resolveActiveAuth(): { token: string; ownerUid: string | null; source: 'stored' | 'environment' | 'none'; updatedAt: string | null } {
  const envOwner = process.env.MCP_OWNER_UID?.trim() || null;
  if (inboundAuthState.stored?.token) {
    return {
      token: inboundAuthState.stored.token,
      ownerUid: inboundAuthState.stored.ownerUid || envOwner,
      source: 'stored',
      updatedAt: inboundAuthState.stored.updatedAt || null,
    };
  }
  const envToken = process.env.MCP_AUTH_TOKEN?.trim() || '';
  if (envToken) {
    return {
      token: envToken,
      ownerUid: envOwner,
      source: 'environment',
      updatedAt: null,
    };
  }
  return { token: '', ownerUid: envOwner, source: 'none', updatedAt: null };
}

export function getInboundMcpStatus(): InboundMcpStatusView {
  const active = resolveActiveAuth();
  return {
    configured: Boolean(active.token),
    maskedToken: maskToken(active.token),
    source: active.source,
    hasOwnerUid: Boolean(active.ownerUid),
    persistent: providerPoolState.kv !== null,
    updatedAt: active.updatedAt,
  };
}

export async function saveInboundMcpToken(params: { token: string; ownerUid?: string }): Promise<InboundMcpStatusView> {
  const cleanToken = cleanSecret(params.token);
  if (cleanToken.length < 16 || cleanToken.length > 512) {
    throw new Error('MCP_AUTH_TOKEN must be between 16 and 512 characters.');
  }
  if (/[^\x21-\x7E]/.test(cleanToken)) {
    throw new Error('MCP_AUTH_TOKEN must contain only printable ASCII characters without spaces.');
  }
  const next: StoredInboundAuth = {
    token: cleanToken,
    ownerUid: (params.ownerUid ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };
  inboundAuthState.stored = next;
  inboundAuthState.loadedAt = Date.now();
  if (providerPoolState.kv) {
    await providerPoolState.kv.put(MCP_INBOUND_AUTH_KEY, JSON.stringify(next));
  }
  return getInboundMcpStatus();
}

export async function clearInboundMcpToken(): Promise<InboundMcpStatusView> {
  inboundAuthState.stored = null;
  inboundAuthState.loadedAt = Date.now();
  if (providerPoolState.kv) {
    await providerPoolState.kv.put(MCP_INBOUND_AUTH_KEY, JSON.stringify({}));
  }
  return getInboundMcpStatus();
}

export async function verifyMcpBearerHeader(
  authHeader: string | undefined
): Promise<{ ok: true; ownerUid: string | null } | { ok: false; status: number; message: string }> {
  await syncInboundMcpAuth();
  const active = resolveActiveAuth();
  if (!active.token) {
    return { ok: false, status: 503, message: 'Lilygpt MCP auth token is not configured in Server Env or Worker secrets.' };
  }
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, message: 'Unauthorized: Bearer MCP token required.' };
  }
  const provided = cleanSecret(authHeader.slice(7));
  if (!provided || !constantTimeEqual(provided, active.token)) {
    return { ok: false, status: 401, message: 'Unauthorized: invalid MCP Bearer token.' };
  }
  return { ok: true, ownerUid: active.ownerUid };
}

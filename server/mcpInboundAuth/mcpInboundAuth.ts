import type { InboundMcpStatusView } from '../mcpTypes/mcpTypes.ts';
import { providerPoolState } from '../providerPoolState/providerPoolState.ts';

const USER_AUTH_PREFIX = 'mcp-inbound-auth-v1:';
const TOKEN_INDEX_PREFIX = 'mcp-inbound-token-v1:';
const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

interface StoredTokenRecord {
  ownerUid: string;
  tokenHash: string;
  maskedToken?: string;
  updatedAt: string;
}

const memoryUserAuth = new Map<string, StoredTokenRecord>();
const memoryTokenIndex = new Map<string, StoredTokenRecord>();

const cleanSecret = (raw: string) => raw.replace(INVISIBLE_CHARS_RE, '').trim();
const maskToken = (token: string) => (!token ? 'Not set' : token.length > 6 ? `••••${token.slice(-6)}` : '••••');

async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0, n = Math.max(aBytes.length, bBytes.length); i < n; i++) diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  return diff === 0;
}

function normalizeRecord(raw: unknown): StoredTokenRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const ownerUid = typeof r.ownerUid === 'string' ? r.ownerUid.trim() : '';
  const tokenHash = typeof r.tokenHash === 'string' ? r.tokenHash.trim() : '';
  if (!ownerUid || !tokenHash) return null;
  return {
    ownerUid,
    tokenHash,
    maskedToken: typeof r.maskedToken === 'string' ? r.maskedToken : '••••',
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
  };
}

async function removeKvKey(key: string): Promise<void> {
  const kv = providerPoolState.kv;
  if (!kv) return;
  if (kv.delete) await kv.delete(key).catch(() => {});
  else await kv.put(key, JSON.stringify({})).catch(() => {});
}

export async function syncInboundMcpAuth(uid?: string): Promise<void> {
  const cleanUid = uid?.trim();
  const kv = providerPoolState.kv;
  if (!kv || !cleanUid) return;
  try {
    const normalized = normalizeRecord(await kv.get(`${USER_AUTH_PREFIX}${cleanUid}`, 'json'));
    if (normalized) memoryUserAuth.set(cleanUid, normalized);
    else memoryUserAuth.delete(cleanUid);
  } catch {
    // Keep last known cache if KV is briefly unavailable.
  }
}

export function getInboundMcpStatus(uid?: string): InboundMcpStatusView {
  const cleanUid = uid?.trim();
  const stored = cleanUid ? memoryUserAuth.get(cleanUid) : undefined;
  const persistent = providerPoolState.kv !== null;
  if (stored?.tokenHash) {
    return {
      configured: true,
      maskedToken: stored.maskedToken ?? '••••',
      source: 'stored',
      hasOwnerUid: true,
      persistent,
      updatedAt: stored.updatedAt || null,
    };
  }
  const envToken = process.env.MCP_AUTH_TOKEN?.trim() || '';
  if (envToken) {
    return {
      configured: true,
      maskedToken: maskToken(envToken),
      source: 'environment',
      hasOwnerUid: Boolean(process.env.MCP_OWNER_UID?.trim()),
      persistent,
      updatedAt: null,
    };
  }
  return { configured: false, maskedToken: 'Not set', source: 'none', hasOwnerUid: Boolean(cleanUid), persistent, updatedAt: null };
}

export async function saveInboundMcpToken(params: {
  token: string;
  ownerUid: string;
}): Promise<InboundMcpStatusView> {
  const ownerUid = params.ownerUid.trim();
  if (!ownerUid) throw new Error('Authenticated user UID is required.');
  const cleanToken = cleanSecret(params.token);
  if (cleanToken.length < 16 || cleanToken.length > 512) {
    throw new Error('MCP_AUTH_TOKEN must be between 16 and 512 characters.');
  }
  if (/[^\x21-\x7E]/.test(cleanToken)) {
    throw new Error('MCP_AUTH_TOKEN must contain only printable ASCII characters without spaces.');
  }

  await syncInboundMcpAuth(ownerUid);
  const prev = memoryUserAuth.get(ownerUid);
  const tokenHash = await hashSecret(cleanToken);
  if (prev?.tokenHash && prev.tokenHash !== tokenHash) {
    memoryTokenIndex.delete(prev.tokenHash);
    await removeKvKey(`${TOKEN_INDEX_PREFIX}${prev.tokenHash}`);
  }

  const updatedAt = new Date().toISOString();
  const userAuth: StoredTokenRecord = { ownerUid, tokenHash, maskedToken: maskToken(cleanToken), updatedAt };
  const idxEntry: StoredTokenRecord = { ownerUid, tokenHash, updatedAt };
  memoryUserAuth.set(ownerUid, userAuth);
  memoryTokenIndex.set(tokenHash, idxEntry);

  if (providerPoolState.kv) {
    await providerPoolState.kv.put(`${USER_AUTH_PREFIX}${ownerUid}`, JSON.stringify(userAuth));
    await providerPoolState.kv.put(`${TOKEN_INDEX_PREFIX}${tokenHash}`, JSON.stringify(idxEntry));
  }
  return getInboundMcpStatus(ownerUid);
}

export async function clearInboundMcpToken(ownerUid: string): Promise<InboundMcpStatusView> {
  const cleanUid = ownerUid.trim();
  if (!cleanUid) throw new Error('Authenticated user UID is required.');
  await syncInboundMcpAuth(cleanUid);
  const prev = memoryUserAuth.get(cleanUid);
  memoryUserAuth.delete(cleanUid);
  if (prev?.tokenHash) {
    memoryTokenIndex.delete(prev.tokenHash);
    await removeKvKey(`${TOKEN_INDEX_PREFIX}${prev.tokenHash}`);
  }
  await removeKvKey(`${USER_AUTH_PREFIX}${cleanUid}`);
  return getInboundMcpStatus(cleanUid);
}

export async function verifyMcpBearerHeader(
  authHeader: string | undefined
): Promise<{ ok: true; ownerUid: string | null } | { ok: false; status: number; message: string }> {
  const envToken = process.env.MCP_AUTH_TOKEN?.trim() || '';
  const hasAnyStored = memoryTokenIndex.size > 0 || providerPoolState.kv !== null;

  if (!envToken && !hasAnyStored) {
    return {
      ok: false,
      status: 503,
      message: 'Lilygpt MCP auth token is not configured in Server Env or Worker secrets.',
    };
  }
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, message: 'Unauthorized: Bearer MCP token required.' };
  }
  const provided = cleanSecret(authHeader.slice(7));
  if (!provided) {
    return { ok: false, status: 401, message: 'Unauthorized: invalid MCP Bearer token.' };
  }

  const providedHash = await hashSecret(provided);
  let matched = memoryTokenIndex.get(providedHash) ?? null;
  if (!matched && providerPoolState.kv) {
    const raw = await providerPoolState.kv.get(`${TOKEN_INDEX_PREFIX}${providedHash}`, 'json').catch(() => null);
    matched = normalizeRecord(raw);
    if (matched) memoryTokenIndex.set(providedHash, matched);
  }

  if (matched && constantTimeEqual(providedHash, matched.tokenHash)) {
    return { ok: true, ownerUid: matched.ownerUid };
  }
  if (envToken && constantTimeEqual(provided, envToken)) {
    return { ok: true, ownerUid: process.env.MCP_OWNER_UID?.trim() || null };
  }
  return { ok: false, status: 401, message: 'Unauthorized: invalid MCP Bearer token.' };
}

export function resetInboundMcpTestState(): void {
  memoryUserAuth.clear();
  memoryTokenIndex.clear();
}

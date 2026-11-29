export interface SupabaseConfig {
  configured: boolean;
  url: string;
  serviceRoleKey: string;
}

function isAllowedSupabaseOrigin(parsed: URL): boolean {
  if (parsed.protocol === 'https:') return true;
  if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
    return true;
  }
  return false;
}

export function getSupabaseConfig(): SupabaseConfig {
  const rawUrl = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!rawUrl || !serviceRoleKey) {
    return { configured: false, url: '', serviceRoleKey: '' };
  }

  try {
    const parsed = new URL(rawUrl);
    if (!isAllowedSupabaseOrigin(parsed)) {
      return { configured: false, url: '', serviceRoleKey: '' };
    }
    return { configured: true, url: parsed.origin, serviceRoleKey };
  } catch {
    return { configured: false, url: '', serviceRoleKey: '' };
  }
}

function buildSupabaseHeaders(key: string, prefer?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function readSupabaseError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  if (!text) return `Supabase returned HTTP ${res.status}.`;
  try {
    const json = JSON.parse(text) as { message?: string; hint?: string; error?: string };
    return json.message || json.error || `Supabase HTTP ${res.status}: ${text.slice(0, 180)}`;
  } catch {
    return `Supabase HTTP ${res.status}: ${text.slice(0, 180)}`;
  }
}

export async function supabaseRest<T>(params: {
  pathAndQuery: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  prefer?: string;
}): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) {
    throw new Error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server.');
  }

  const res = await fetch(`${cfg.url}/rest/v1/${params.pathAndQuery.replace(/^\/+/, '')}`, {
    method: params.method ?? 'GET',
    headers: buildSupabaseHeaders(cfg.serviceRoleKey, params.prefer),
    ...(params.body !== undefined ? { body: JSON.stringify(params.body) } : {}),
  });

  if (!res.ok) {
    throw new Error(await readSupabaseError(res));
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) return undefined as T;
  const raw = await res.text();
  return (raw ? JSON.parse(raw) : undefined) as T;
}

export async function supabaseRpc<T>(fnName: string, args: Record<string, unknown>): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) {
    throw new Error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server.');
  }

  const res = await fetch(`${cfg.url}/rest/v1/rpc/${encodeURIComponent(fnName)}`, {
    method: 'POST',
    headers: buildSupabaseHeaders(cfg.serviceRoleKey),
    body: JSON.stringify(args),
  });

  if (!res.ok) {
    throw new Error(await readSupabaseError(res));
  }

  const raw = await res.text();
  return (raw ? JSON.parse(raw) : undefined) as T;
}

import type { Request, Response } from 'express';
import type { KvNamespaceLike } from '../server/providerPoolTypes/providerPoolTypes.ts';

export function createMemoryKv(): KvNamespaceLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string, type?: 'text' | 'json'): Promise<unknown> {
      const raw = store.get(key);
      if (raw === undefined) return null;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key: string, value: string): Promise<void> {
      store.set(key, value);
    },
    async delete(key: string): Promise<void> {
      store.delete(key);
    },
  };
}

export interface MockResponseState {
  statusCode: number;
  headers: Record<string, string>;
  jsonPayload: unknown;
  chunks: string[];
  ended: boolean;
  res: Response;
}

export function createMockResponse(): MockResponseState {
  const listeners = new Map<string, Array<() => void>>();
  const state: MockResponseState = {
    statusCode: 200,
    headers: {},
    jsonPayload: undefined,
    chunks: [],
    ended: false,
    res: null as unknown as Response,
  };
  const resObj = {
    get statusCode() {
      return state.statusCode;
    },
    set statusCode(code: number) {
      state.statusCode = code;
    },
    get writableEnded() {
      return state.ended;
    },
    status(code: number) {
      state.statusCode = code;
      return resObj;
    },
    setHeader(name: string, value: string) {
      state.headers[name.toLowerCase()] = String(value);
      return resObj;
    },
    flushHeaders() {
      return resObj;
    },
    json(payload: unknown) {
      state.jsonPayload = payload;
      state.ended = true;
      return resObj;
    },
    write(chunk: string) {
      state.chunks.push(String(chunk));
      return true;
    },
    end(chunk?: string) {
      if (chunk) state.chunks.push(String(chunk));
      state.ended = true;
      for (const cb of listeners.get('close') ?? []) cb();
      return resObj;
    },
    on(event: string, cb: () => void) {
      const list = listeners.get(event) ?? [];
      list.push(cb);
      listeners.set(event, list);
      return resObj;
    },
  };
  state.res = resObj as unknown as Response;
  return state;
}

export function createMockRequest(opts: {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  params?: Record<string, string>;
  query?: Record<string, string>;
  waitUntil?: (p: Promise<unknown>) => void;
}): Request {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts.headers ?? {})) {
    headers[k.toLowerCase()] = v;
  }
  return {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body,
    params: opts.params ?? {},
    query: opts.query ?? {},
    ...(opts.waitUntil ? { waitUntil: opts.waitUntil } : {}),
  } as unknown as Request;
}

export async function withMockedFetch(
  handler: (url: string, init?: RequestInit) => Promise<globalThis.Response>,
  run: () => Promise<void>
): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { idToken?: string };
      const uid = parsedBody.idToken;
      if (uid && uid.startsWith('valid-uid:')) {
        const cleanUid = uid.slice('valid-uid:'.length);
        return globalThis.Response.json({ users: [{ localId: cleanUid, email: `${cleanUid}@example.com` }] });
      }
      return globalThis.Response.json({ error: { message: 'INVALID_ID_TOKEN' } }, { status: 400 });
    }
    return handler(url, init);
  }) as typeof fetch;

  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

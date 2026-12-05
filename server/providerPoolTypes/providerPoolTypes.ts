/**
 * router   - main chat, agent, documents, Gmail and Drive tools (OpenAI-compatible).
 * verifier - router used for fact-check verification; falls back to the main router pool when empty.
 * gemini   - final fallback once every router key has failed.
 * mcp      - external Model Context Protocol servers (URL + optional Bearer token).
 */
export type ProviderId = 'router' | 'verifier' | 'gemini' | 'mcp';

/** One saved credential. Router and Verifier entries also carry a URL and an optional model. */
export interface ProviderEntry {
  id: string;
  label: string;
  apiKey: string;
  url?: string;
  model?: string;
}

/** What the browser is allowed to see: the key is always masked. */
export interface ProviderEntryView {
  id: string;
  label: string;
  maskedKey: string;
  url: string;
  model: string;
  source: 'stored' | 'environment';
}

export interface ProviderPoolView {
  provider: ProviderId;
  entries: ProviderEntryView[];
  nextSlot: number;
  lastUsedSlot: number | null;
}

export interface ProviderEntryInput {
  provider: ProviderId;
  id?: string;
  label: string;
  apiKey?: string;
  url?: string;
  model?: string;
}

export interface ProviderAttempt {
  index: number;
  slot: number;
  entry: ProviderEntry;
}

/** The subset of a Cloudflare KV namespace this app uses. */
export interface KvNamespaceLike {
  get(key: string, type: 'json'): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
  delete?(key: string): Promise<void>;
}

import type { Request } from 'express';
import type { RuntimeSecrets } from '../serverTypes/serverTypes.ts';

const MAX_FIELD_LENGTH = 4096;
const MAX_MODAL_KEYS = 32;

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_FIELD_LENGTH) : '';
}

function readHeaderOverrides(req: Request): Record<string, unknown> {
  // Read from `req.headers` (not `req.header()`): the Cloudflare Worker request mock only exposes `headers`.
  const header = req.headers['x-lily-secrets'];
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function readEnvModalKeys(): string[] {
  return (process.env.MODAL_API_KEYS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * Resolves effective secrets for one request. Values the user saved in Settings
 * (sent as the `x-lily-secrets` header) win; server environment variables are the fallback.
 * The result must never be logged or echoed back to the client.
 */
export function resolveRuntimeSecrets(req: Request): RuntimeSecrets {
  const overrides = readHeaderOverrides(req);
  const overrideKeys = Array.isArray(overrides.modalApiKeys)
    ? overrides.modalApiKeys.map(cleanText).filter((key) => key.length > 0).slice(0, MAX_MODAL_KEYS)
    : [];

  return {
    modalApiUrl: cleanText(overrides.modalApiUrl) || process.env.MODAL_API_URL?.trim() || '',
    modalApiKeys: overrideKeys.length > 0 ? overrideKeys : readEnvModalKeys(),
    modalModel:
      cleanText(overrides.modalModel) || process.env.MODAL_MODEL?.trim() || 'Qwen/Qwen3-0.6B',
    geminiApiKey: cleanText(overrides.geminiApiKey) || process.env.GEMINI_API_KEY?.trim() || '',
    verifierRouterUrl:
      cleanText(overrides.verifierRouterUrl) || process.env.VERIFIER_ROUTER_URL?.trim() || '',
    verifierApiKey:
      cleanText(overrides.verifierApiKey) || process.env.VERIFIER_API_KEY?.trim() || '',
    verifierModel:
      cleanText(overrides.verifierModel) || process.env.VERIFIER_MODEL?.trim() || 'gpt-4o-mini',
  };
}

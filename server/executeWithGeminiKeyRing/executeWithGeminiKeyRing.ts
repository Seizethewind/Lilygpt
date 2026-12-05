import type { GoogleGenAI } from '@google/genai';
import { createGeminiClient } from '../createGeminiClient/createGeminiClient.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b(401|403|408|429|500|502|503|504)\b|RESOURCE_EXHAUSTED|API key not valid|quota/i.test(msg);
}

export async function executeWithGeminiKeyRing<T>(
  operation: (ai: GoogleGenAI) => Promise<T>,
  signal?: AbortSignal,
  uid?: string
): Promise<T> {
  const { attempts } = manageProviderPools({ mode: 'acquire', provider: 'gemini', uid });
  if (attempts.length === 0) {
    throw new Error(
      'No Gemini entries configured. Add one in Settings > Server Env to run LilyAi.'
    );
  }

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    if (signal?.aborted) throw new Error('Request aborted.');
    const attempt = attempts[i];
    try {
      const result = await operation(createGeminiClient(attempt.entry.apiKey));
      manageProviderPools({ mode: 'commit', provider: 'gemini', usedIndex: attempt.index, uid });
      return result;
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
      if (i + 1 < attempts.length && isRetryableGeminiError(err)) continue;
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All Gemini entries failed.');
}

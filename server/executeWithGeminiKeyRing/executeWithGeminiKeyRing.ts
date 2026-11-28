import type { GoogleGenAI } from '@google/genai';
import { createGeminiClient } from '../createGeminiClient/createGeminiClient.ts';
import { manageServerEnv } from '../serverEnvRegistry/serverEnvRegistry.ts';

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b(401|403|408|429|500|502|503|504)\b|RESOURCE_EXHAUSTED|API key not valid|quota/i.test(msg);
}

export async function executeWithGeminiKeyRing<T>(
  operation: (ai: GoogleGenAI) => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  const { attempts } = manageServerEnv({ mode: 'acquireKeys', name: 'GEMINI_API_KEY' });
  if (attempts.length === 0) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add key(s) in Settings > Server Env to run LilyAi.'
    );
  }

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    if (signal?.aborted) throw new Error('Request aborted.');
    const attempt = attempts[i];
    try {
      const result = await operation(createGeminiClient(attempt.key));
      manageServerEnv({ mode: 'commitKey', name: 'GEMINI_API_KEY', usedIndex: attempt.index });
      return result;
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
      if (i + 1 < attempts.length && isRetryableGeminiError(err)) continue;
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All GEMINI_API_KEY slots failed.');
}

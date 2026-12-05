import { executeWithGeminiKeyRing } from '../executeWithGeminiKeyRing/executeWithGeminiKeyRing.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';

const EMBEDDING_MODEL = 'gemini-embedding-2';
const EMBEDDING_DIMENSIONS = 768;

/**
 * Generates a 768-dimension vector embedding using Gemini when configured for this user.
 * Returns null cleanly when no Gemini keys are available so callers fall back to keyword search.
 */
export async function generateGeminiEmbedding(text: string, uid?: string): Promise<number[] | null> {
  const clean = text.trim().slice(0, 4000);
  if (!clean) return null;

  const hasGemini = manageProviderPools({ mode: 'count', provider: 'gemini', uid }).count > 0;
  if (!hasGemini) return null;

  try {
    const result = await executeWithGeminiKeyRing(
      (ai) =>
        ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: clean,
          config: { outputDimensionality: EMBEDDING_DIMENSIONS },
        }),
      undefined,
      uid
    );
    const values = result.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
      return null;
    }
    return values;
  } catch {
    return null;
  }
}

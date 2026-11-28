import type { EpisodicExample } from '../agentTypes/agentTypes.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'what', 'when',
  'where', 'how', 'can', 'you', 'your', 'about', 'into', 'please', 'make',
]);

export function extractMemoryKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9_.\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return Array.from(new Set(tokens)).slice(0, 24);
}

export function searchEpisodicMemory(
  query: string,
  examples: EpisodicExample[],
  limit = 5
): EpisodicExample[] {
  if (examples.length === 0) return [];
  const queryTerms = new Set(extractMemoryKeywords(query));

  const scored = examples.map((ex, idx) => {
    const itemTerms = ex.keywords?.length
      ? ex.keywords
      : extractMemoryKeywords(`${ex.prompt} ${ex.lesson ?? ''} ${ex.toolName ?? ''}`);

    let overlap = 0;
    for (const term of itemTerms) {
      if (queryTerms.has(term)) overlap += 2;
    }

    const correctionBoost = ex.wasCorrection && ex.lesson ? 1.5 : 0;
    const recencyBoost = (idx + 1) / Math.max(1, examples.length);
    return { ex, score: overlap + correctionBoost + recencyBoost };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.ex);
}

import type { GenerateContentResponse } from '@google/genai';
import type { ServerGroundingSource } from '../serverTypes/serverTypes.ts';

export function extractGroundingSources(
  response: GenerateContentResponse
): ServerGroundingSource[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) {
    return [];
  }

  const seen = new Set<string>();
  const sources: ServerGroundingSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri?.trim();
    if (!uri || seen.has(uri)) {
      continue;
    }
    seen.add(uri);
    sources.push({
      title: chunk.web?.title?.trim() || uri,
      url: uri,
    });
  }

  return sources;
}

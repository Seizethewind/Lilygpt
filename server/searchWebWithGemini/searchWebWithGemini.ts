import { executeWithGeminiKeyRing } from '../executeWithGeminiKeyRing/executeWithGeminiKeyRing.ts';
import { extractGroundingSources } from '../extractGroundingSources/extractGroundingSources.ts';
import type { ServerGroundingSource } from '../serverTypes/serverTypes.ts';

export async function searchWebWithGemini(
  query: string
): Promise<{ summary: string; sources: ServerGroundingSource[] }> {
  if (!query) {
    return { summary: 'Empty search query.', sources: [] };
  }
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return {
      summary:
        'Live Google Search grounding is unavailable because GEMINI_API_KEY is not configured. Answer using any built-in knowledge or note the search limitation.',
      sources: [],
    };
  }

  const response = await executeWithGeminiKeyRing((ai) =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Search the web and summarize verified facts for: ${query}`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    })
  );

  const sources = extractGroundingSources(response);
  return {
    summary: (response.text ?? '').trim() || 'No search summary returned.',
    sources,
  };
}

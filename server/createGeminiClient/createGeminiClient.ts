import { GoogleGenAI } from '@google/genai';

export function createGeminiClient(apiKeyOverride?: string): GoogleGenAI {
  const apiKey = (
    apiKeyOverride ??
    (process.env.GEMINI_API_KEY ?? '').split(',').map((k) => k.trim()).find(Boolean)
  )?.trim();

  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Server Env to run LilyAi.'
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

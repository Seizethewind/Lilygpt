import { Type } from '@google/genai';
import { createGeminiClient } from '../createGeminiClient/createGeminiClient.ts';
import type {
  VerifierCheckRequest,
  VerifierCheckResponse,
} from '../serverTypes/serverTypes.ts';

export async function verifyWithGemini(
  payload: VerifierCheckRequest,
  geminiApiKey?: string
): Promise<VerifierCheckResponse> {
  const startedAt = Date.now();
  const ai = createGeminiClient(geminiApiKey);

  const docContext = payload.documents
    .filter((doc) => Boolean(doc.textContent))
    .map((doc) => `Document "${doc.name}":\n${(doc.textContent ?? '').slice(0, 12000)}`)
    .join('\n\n');

  const traceSummary = payload.toolTrace
    .map((step, i) => `${i + 1}. [${step.status}] ${step.label}: ${step.detail}`)
    .join('\n');

  const auditPrompt = [
    'You are the anti-hallucination verification auditor for LilyAigptv0.1.0, a small local 0.6B browser agent.',
    'Check whether LilyAigptv0.1.0 hallucinated facts, ignored tool outputs, miscalculated, or lost track of the task.',
    `User Prompt:\n${payload.prompt}`,
    traceSummary ? `Executed Tool Trace:\n${traceSummary}` : 'Executed Tool Trace: None',
    docContext ? `Attached Documents:\n${docContext}` : 'Attached Documents: None',
    `Local Agent Draft:\n${payload.localDraft}`,
    'If the local draft is accurate and complete, set hallucinationDetected=false and return the cleaned/verified answer in correctedContent.',
    'If the local draft hallucinated, drifted, or failed, set hallucinationDetected=true, list specific issues, and provide an accurate correctedContent.',
  ].join('\n\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: auditPrompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          hallucinationDetected: { type: Type.BOOLEAN },
          issues: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          correctedContent: { type: Type.STRING },
        },
        required: ['hallucinationDetected', 'issues', 'correctedContent'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    hallucinationDetected?: boolean;
    issues?: string[];
    correctedContent?: string;
  };

  const hallucinated = Boolean(parsed.hallucinationDetected);
  return {
    verdict: hallucinated ? 'corrected' : 'verified',
    provider: 'gemini',
    modelUsed: 'gemini-4-hydrogen',
    hallucinationDetected: hallucinated,
    issues: Array.isArray(parsed.issues) ? parsed.issues.map(String) : [],
    correctedContent: String(parsed.correctedContent || payload.localDraft),
    durationMs: Date.now() - startedAt,
  };
}

import { Type } from '@google/genai';
import { executeWithGeminiKeyRing } from '../executeWithGeminiKeyRing/executeWithGeminiKeyRing.ts';
import type {
  VerifierCheckRequest,
  VerifierCheckResponse,
} from '../serverTypes/serverTypes.ts';

export async function verifyWithGemini(
  payload: VerifierCheckRequest
): Promise<VerifierCheckResponse> {
  const startedAt = Date.now();
  const attemptLabel =
    payload.attemptNumber && payload.maxAttempts
      ? `Attempt ${payload.attemptNumber} of ${payload.maxAttempts}`
      : 'Single pass';

  const docContext = payload.documents
    .filter((doc) => Boolean(doc.textContent))
    .map((doc) => `Document "${doc.name}":\n${(doc.textContent ?? '').slice(0, 12000)}`)
    .join('\n\n');

  const traceSummary = payload.toolTrace
    .map((step, i) =>
      step.rawOutput
        ? `${i + 1}. [${step.status}] ${step.label}: ${step.detail}\nTool Output JSON:\n${step.rawOutput.slice(0, 24000)}`
        : `${i + 1}. [${step.status}] ${step.label}: ${step.detail}`
    )
    .join('\n\n');

  const auditPrompt = [
    `You are the strict anti-hallucination fact-check auditor for Lilygpt (${attemptLabel}).`,
    'Check whether the local model hallucinated facts, ignored tool outputs, miscalculated, or drifted from the user request.',
    'Treat Executed Tool Trace entries (e.g. gmail_scan, drive_list, evaluateMath) as verified ground truth alongside Attached Documents—do NOT flag tool-returned email details as ungrounded when Attached Documents is None.',
    'Summarizing a capped subset (e.g. up to 10 emails) while accurately reporting the total match count from the tool trace is valid and must NOT be flagged as incomplete or hallucinated.',
    `User Prompt:\n${payload.prompt}`,
    traceSummary ? `Executed Tool Trace:\n${traceSummary}` : 'Executed Tool Trace: None',
    docContext ? `Attached Documents:\n${docContext}` : 'Attached Documents: None',
    `Local Agent Draft:\n${payload.localDraft}`,
    'If the local draft is accurate and faithful to tool outputs/documents, set hallucinationDetected=false, issues=[], lesson="" (or brief best-practice rule), and return the clean final answer in correctedContent.',
    'If the local draft hallucinated, miscalculated, or fabricated facts not present in tools/documents, set hallucinationDetected=true, list actionable issues so the local model can retry and fix them, provide a 1-sentence reusable lesson for memory, and provide an accurate correctedContent.',
  ].join('\n\n');

  const response = await executeWithGeminiKeyRing((ai) =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: auditPrompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hallucinationDetected: { type: Type.BOOLEAN },
            issues: { type: Type.ARRAY, items: { type: Type.STRING } },
            correctedContent: { type: Type.STRING },
            lesson: { type: Type.STRING },
          },
          required: ['hallucinationDetected', 'issues', 'correctedContent', 'lesson'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    hallucinationDetected?: boolean;
    issues?: string[];
    correctedContent?: string;
    lesson?: string;
  };

  const hallucinated = Boolean(parsed.hallucinationDetected);
  return {
    verdict: hallucinated ? 'corrected' : 'verified',
    provider: 'gemini',
    modelUsed: 'gemini-4-hydrogen',
    hallucinationDetected: hallucinated,
    issues: Array.isArray(parsed.issues) ? parsed.issues.map(String) : [],
    correctedContent: String(parsed.correctedContent || payload.localDraft),
    lesson: typeof parsed.lesson === 'string' ? parsed.lesson.trim() : '',
    durationMs: Date.now() - startedAt,
  };
}

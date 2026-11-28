import { manageServerEnv } from '../serverEnvRegistry/serverEnvRegistry.ts';
import type {
  VerifierCheckRequest,
  VerifierCheckResponse,
} from '../serverTypes/serverTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

export async function verifyWithRouter(
  payload: VerifierCheckRequest
): Promise<VerifierCheckResponse> {
  const startedAt = Date.now();
  const rawUrl = process.env.VERIFIER_ROUTER_URL?.trim();
  const model = process.env.VERIFIER_MODEL?.trim() || 'gpt-4o-mini';
  const { attempts } = manageServerEnv({ mode: 'acquireKeys', name: 'VERIFIER_API_KEY' });

  if (!rawUrl || attempts.length === 0) {
    throw new Error(
      'VERIFIER_ROUTER_URL and VERIFIER_API_KEY must be set in Settings > Server Env to use router verification.'
    );
  }

  const baseUrl = validateRouterUrl(rawUrl);
  const endpoint = baseUrl.pathname.endsWith('/chat/completions')
    ? baseUrl.toString()
    : `${baseUrl.toString().replace(/\/+$/, '')}/chat/completions`;

  const attemptLabel =
    payload.attemptNumber && payload.maxAttempts
      ? `Attempt ${payload.attemptNumber} of ${payload.maxAttempts}`
      : 'Single pass';

  const docContext = payload.documents
    .filter((doc) => Boolean(doc.textContent))
    .map((doc) => `Document "${doc.name}":\n${(doc.textContent ?? '').slice(0, 12000)}`)
    .join('\n\n');

  const traceSummary = payload.toolTrace
    .map((step, i) => `${i + 1}. [${step.status}] ${step.label}: ${step.detail}`)
    .join('\n');

  let lastError = 'All VERIFIER_API_KEY slots failed.';
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${attempt.key}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                `You are a strict anti-hallucination fact-check auditor for Lilygpt (${attemptLabel}). ` +
                'Return valid JSON with keys: hallucinationDetected (boolean), issues (string[]), correctedContent (string), lesson (string — a 1-sentence rule for future prompts).',
            },
            {
              role: 'user',
              content: [
                `User Prompt:\n${payload.prompt}`,
                traceSummary ? `Tool Trace:\n${traceSummary}` : 'Tool Trace: None',
                docContext ? `Documents:\n${docContext}` : 'Documents: None',
                `Local Draft:\n${payload.localDraft}`,
              ].join('\n\n'),
            },
          ],
        }),
      });

      if (!response.ok) {
        lastError = `Router verifier slot ${attempt.slot} returned HTTP ${response.status}.`;
        const retryable = [401, 403, 408, 429, 500, 502, 503, 504].includes(response.status);
        if (retryable && i + 1 < attempts.length) continue;
        throw new Error(lastError);
      }

      manageServerEnv({ mode: 'commitKey', name: 'VERIFIER_API_KEY', usedIndex: attempt.index });
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content?.trim() ?? '{}';
      const parsed = JSON.parse(rawContent) as {
        hallucinationDetected?: boolean;
        issues?: string[];
        correctedContent?: string;
        lesson?: string;
      };

      const hallucinated = Boolean(parsed.hallucinationDetected);
      return {
        verdict: hallucinated ? 'corrected' : 'verified',
        provider: 'router',
        modelUsed: model,
        hallucinationDetected: hallucinated,
        issues: Array.isArray(parsed.issues) ? parsed.issues.map(String) : [],
        correctedContent: String(parsed.correctedContent || payload.localDraft),
        lesson: typeof parsed.lesson === 'string' ? parsed.lesson.trim() : '',
        durationMs: Date.now() - startedAt,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : `Router slot ${attempt.slot} failed.`;
      if (i + 1 >= attempts.length) throw new Error(lastError);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error(lastError);
}

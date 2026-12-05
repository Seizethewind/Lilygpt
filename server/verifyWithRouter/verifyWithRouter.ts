import { buildRouterEndpoint } from '../buildRouterEndpoint/buildRouterEndpoint.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { resolveVerifierPool } from '../resolveVerifierPool/resolveVerifierPool.ts';
import type {
  VerifierCheckRequest,
  VerifierCheckResponse,
} from '../serverTypes/serverTypes.ts';

const DEFAULT_ROUTER_MODEL = 'gpt-4o-mini';

export async function verifyWithRouter(
  payload: VerifierCheckRequest
): Promise<VerifierCheckResponse> {
  const startedAt = Date.now();
  const pool = resolveVerifierPool();
  const { attempts } = manageProviderPools({ mode: 'acquire', provider: pool });

  if (attempts.length === 0) {
    throw new Error(
      'No Router entries configured. Add one in Settings > Server Env to use router verification.'
    );
  }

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

function parseVerifierJson(raw: string): {
  hallucinationDetected?: boolean;
  issues?: string[];
  correctedContent?: string;
  lesson?: string;
} {
  const stripped = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try {
    return JSON.parse(stripped) as Record<string, unknown>;
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(stripped.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Router verifier returned non-JSON output.');
  }
}

  let lastError = 'All Router entries failed.';
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const { entry } = attempt;
    const model = entry.model || DEFAULT_ROUTER_MODEL;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    const messages = [
      {
        role: 'system',
        content:
          `You are a strict anti-hallucination fact-check auditor for Lilygpt (${attemptLabel}). ` +
          'Treat Tool Trace outputs (e.g. gmail_scan, drive_list) as verified ground truth even when Documents is None; ' +
          'listing a capped subset (e.g. up to 10 emails) while accurately stating the total matched count is valid and not a hallucination. ' +
          'Return valid JSON only with keys: hallucinationDetected (boolean), issues (string[]), correctedContent (string), lesson (string — a 1-sentence rule for future prompts).',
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
    ];
    try {
      const endpoint = buildRouterEndpoint(entry.url ?? '');
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.apiKey}` };
      let response = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({ model, response_format: { type: 'json_object' }, messages }),
      });

      if (response.status === 400 || response.status === 422) {
        response = await fetch(endpoint, {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({ model, messages }),
        });
      }

      if (!response.ok) {
        lastError = `Router "${entry.label}" returned HTTP ${response.status}.`;
        const retryable = [401, 403, 408, 429, 500, 502, 503, 504].includes(response.status);
        if (retryable && i + 1 < attempts.length) continue;
        throw new Error(lastError);
      }

      manageProviderPools({ mode: 'commit', provider: pool, usedIndex: attempt.index });
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content?.trim() ?? '{}';
      const parsed = parseVerifierJson(rawContent);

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
      lastError = err instanceof Error ? err.message : `Router "${entry.label}" failed.`;
      if (i + 1 >= attempts.length) throw new Error(lastError);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error(lastError);
}

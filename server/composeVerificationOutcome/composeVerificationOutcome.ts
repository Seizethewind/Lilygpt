import { buildRouterEndpoint } from '../buildRouterEndpoint/buildRouterEndpoint.ts';
import { executeWithGeminiKeyRing } from '../executeWithGeminiKeyRing/executeWithGeminiKeyRing.ts';
import { manageProviderPools } from '../manageProviderPools/manageProviderPools.ts';
import { resolveVerifierPool } from '../resolveVerifierPool/resolveVerifierPool.ts';
import type {
  VerifierComposeRequest,
  VerifierComposeResponse,
} from '../serverTypes/serverTypes.ts';

const DEFAULT_ROUTER_MODEL = 'gpt-4o-mini';

function buildFallbackMessage(req: VerifierComposeRequest): string {
  if (req.succeeded) {
    return req.finalDraft;
  }
  const issueLines = req.issues.length > 0
    ? req.issues.map((i) => `- ${i}`).join('\n')
    : '- The draft did not pass fact-check validation.';
  return [
    `### Verification Failed (${req.attemptsUsed}/${req.maxAttempts} attempts)`,
    'Lilygpt could not pass all fact-check constraints after retrying.',
    '',
    '**Unresolved Issues:**',
    issueLines,
    '',
    '**Latest Draft:**',
    req.finalDraft,
  ].join('\n');
}

function buildComposePrompt(req: VerifierComposeRequest): string {
  const statusLine = req.succeeded
    ? `Verification SUCCEEDED on attempt ${req.attemptsUsed} of ${req.maxAttempts}.`
    : `Verification FAILED after ${req.attemptsUsed} of ${req.maxAttempts} attempts.`;

  const traceBlock = (req.toolTrace ?? [])
    .map((step, i) =>
      step.rawOutput
        ? `${i + 1}. [${step.status}] ${step.label}: ${step.detail}\nTool Output JSON:\n${step.rawOutput.slice(0, 24000)}`
        : `${i + 1}. [${step.status}] ${step.label}: ${step.detail}`
    )
    .join('\n\n');

  return [
    'You are Lilygpt reporting the outcome of a fact-checked task to the user.',
    statusLine,
    `Original User Request:\n${req.prompt}`,
    traceBlock ? `Executed Tool Trace & Raw Output JSON:\n${traceBlock}` : '',
    `Model Output:\n${req.finalDraft}`,
    req.issues.length > 0 ? `Verifier Findings:\n- ${req.issues.join('\n- ')}` : 'Verifier Findings: None',
    req.succeeded
      ? 'Compose the clean, accurate final Markdown answer directly for the user using only verified details from the Model Output and Executed Tool Trace & Raw Output JSON. Preserve real email previews/counts without robotic boilerplate.'
      : 'Compose a clear, honest Markdown message informing the user that verification FAILED after max retries, explain the unresolved issues clearly, and share any verified tool results (e.g. exact counts and real email previews from Tool Output JSON) or safe next step.',
  ].filter(Boolean).join('\n\n');
}

async function composeViaRouter(req: VerifierComposeRequest): Promise<VerifierComposeResponse> {
  const startedAt = Date.now();
  const pool = resolveVerifierPool();
  const { attempts } = manageProviderPools({ mode: 'acquire', provider: pool });
  if (attempts.length === 0) throw new Error('Router not configured');

  for (const attempt of attempts) {
    const { entry } = attempt;
    const model = entry.model || DEFAULT_ROUTER_MODEL;
    try {
      const res = await fetch(buildRouterEndpoint(entry.url ?? ''), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.apiKey}` },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: buildComposePrompt(req) }],
        }),
      });
      if (!res.ok) continue;
      manageProviderPools({ mode: 'commit', provider: pool, usedIndex: attempt.index });
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (text) {
        return {
          composedMessage: text,
          provider: 'router',
          modelUsed: model,
          durationMs: Date.now() - startedAt,
        };
      }
    } catch {
      // Try the next Router entry.
    }
  }
  throw new Error('Router compose failed');
}

export async function composeVerificationOutcome(
  req: VerifierComposeRequest
): Promise<VerifierComposeResponse> {
  const startedAt = Date.now();
  const hasGemini = manageProviderPools({ mode: 'count', provider: 'gemini' }).count > 0;
  const hasRouter =
    manageProviderPools({ mode: 'count', provider: resolveVerifierPool() }).count > 0;

  // Router first; Gemini only as the final fallback. Explicit choices stay strict.
  const tryRouter = req.preferredProvider !== 'gemini' && hasRouter;
  const tryGemini = req.preferredProvider !== 'router' && hasGemini;

  if (tryRouter) {
    try {
      return await composeViaRouter(req);
    } catch {
      // Fall through to Gemini, then the deterministic report.
    }
  }

  if (tryGemini) {
    try {
      const response = await executeWithGeminiKeyRing((ai) =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: buildComposePrompt(req),
        })
      );
      const text = (response.text ?? '').trim();
      if (text) {
        return {
          composedMessage: text,
          provider: 'gemini',
          modelUsed: 'gemini-4-hydrogen',
          durationMs: Date.now() - startedAt,
        };
      }
    } catch {
      // Fall back cleanly to deterministic outcome report below.
    }
  }

  return {
    composedMessage: buildFallbackMessage(req),
    provider: 'fallback',
    modelUsed: 'deterministic',
    durationMs: Date.now() - startedAt,
  };
}

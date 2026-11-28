import { executeWithGeminiKeyRing } from '../executeWithGeminiKeyRing/executeWithGeminiKeyRing.ts';
import { manageServerEnv } from '../serverEnvRegistry/serverEnvRegistry.ts';
import type {
  VerifierComposeRequest,
  VerifierComposeResponse,
} from '../serverTypes/serverTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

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

  return [
    'You are Lilygpt reporting the outcome of a fact-checked task to the user.',
    statusLine,
    `Original User Request:\n${req.prompt}`,
    `Model Output:\n${req.finalDraft}`,
    req.issues.length > 0 ? `Verifier Findings:\n- ${req.issues.join('\n- ')}` : 'Verifier Findings: None',
    req.succeeded
      ? 'Compose the clean, accurate final Markdown answer directly for the user. Briefly note if corrections were applied, without robotic boilerplate.'
      : 'Compose a clear, honest Markdown message informing the user that verification FAILED after 10/max retries, explain the unresolved issues clearly, and share any verified parts or safe next step.',
  ].join('\n\n');
}

async function composeViaRouter(req: VerifierComposeRequest): Promise<VerifierComposeResponse> {
  const startedAt = Date.now();
  const rawUrl = process.env.VERIFIER_ROUTER_URL?.trim();
  const model = process.env.VERIFIER_MODEL?.trim() || 'gpt-4o-mini';
  const { attempts } = manageServerEnv({ mode: 'acquireKeys', name: 'VERIFIER_API_KEY' });
  if (!rawUrl || attempts.length === 0) throw new Error('Router not configured');

  const baseUrl = validateRouterUrl(rawUrl);
  const endpoint = baseUrl.pathname.endsWith('/chat/completions')
    ? baseUrl.toString()
    : `${baseUrl.toString().replace(/\/+$/, '')}/chat/completions`;

  for (const attempt of attempts) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${attempt.key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: buildComposePrompt(req) }],
      }),
    });
    if (!res.ok) continue;
    manageServerEnv({ mode: 'commitKey', name: 'VERIFIER_API_KEY', usedIndex: attempt.index });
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
  }
  throw new Error('Router compose failed');
}

export async function composeVerificationOutcome(
  req: VerifierComposeRequest
): Promise<VerifierComposeResponse> {
  const startedAt = Date.now();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasRouter = Boolean(process.env.VERIFIER_ROUTER_URL?.trim() && process.env.VERIFIER_API_KEY?.trim());

  const preferRouter =
    req.preferredProvider === 'router' || (req.preferredProvider !== 'gemini' && !hasGemini && hasRouter);

  try {
    if (preferRouter && hasRouter) {
      return await composeViaRouter(req);
    }
    if (hasGemini) {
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
    }
  } catch {
    // Fall back cleanly to deterministic outcome report below.
  }

  return {
    composedMessage: buildFallbackMessage(req),
    provider: 'fallback',
    modelUsed: 'deterministic',
    durationMs: Date.now() - startedAt,
  };
}

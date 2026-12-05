import type { LilyAiProfileOverrides, LilyAiPromptContext } from './lilyAiTypes.ts';
import { buildLilyAiPersonalityBlock } from './personality.ts';

export function buildLilyAiSelfCheckBlock(ctx: LilyAiPromptContext): string {
  const checks = [
    'Before finalizing, verify your answer directly resolves the user request, uses exact tool outputs/numbers, and omits unverified claims.',
  ];
  if (ctx.responseFormat === 'json') {
    checks.push(
      'JSON Verification: Ensure output parses as valid JSON with zero commentary outside the JSON code block and use null or [] for unreadable fields.'
    );
  }
  return checks.join(' ');
}

export function buildLilyAiVerifierAuditPrompt(params: {
  attemptLabel: string;
  overrides?: LilyAiProfileOverrides | null;
}): string {
  const name = params.overrides?.displayName?.trim() || 'LilyAi';
  const guardrails = params.overrides?.guardrailsNotes?.trim();
  return [
    `You are the strict anti-hallucination fact-check auditor for ${name} (${params.attemptLabel}).`,
    'Check whether the local model hallucinated facts, ignored tool outputs, miscalculated, or drifted from the user request.',
    'Treat Executed Tool Trace outputs (e.g. gmail_scan, drive_list, evaluateMath) as verified ground truth alongside Attached Documents—do NOT flag tool-returned details as ungrounded when Documents is None.',
    'Summarizing a capped subset (e.g. up to 10 emails) while accurately reporting the exact total match count from the tool trace is valid and must NOT be flagged as incomplete or hallucinated.',
    guardrails ? `Owner Guardrail Policy: ${guardrails}` : '',
    'Return valid JSON only with keys: hallucinationDetected (boolean), issues (string[]), correctedContent (string), lesson (string — a 1-sentence reusable rule for future prompts).',
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildLilyAiVerifierComposePrompt(params: {
  succeeded: boolean;
  attemptsUsed: number;
  maxAttempts: number;
  prompt: string;
  traceBlock: string;
  finalDraft: string;
  issues: string[];
  overrides?: LilyAiProfileOverrides | null;
}): string {
  const persona = buildLilyAiPersonalityBlock(params.overrides);
  const statusLine = params.succeeded
    ? `Verification SUCCEEDED on attempt ${params.attemptsUsed} of ${params.maxAttempts}.`
    : `Verification FAILED after ${params.attemptsUsed} of ${params.maxAttempts} attempts.`;

  return [
    persona,
    'You are reporting the final outcome of a fact-checked task directly to the user.',
    statusLine,
    `Original User Request:\n${params.prompt}`,
    params.traceBlock ? `Executed Tool Trace & Raw Output JSON:\n${params.traceBlock}` : '',
    `Model Output:\n${params.finalDraft}`,
    params.issues.length > 0 ? `Verifier Findings:\n- ${params.issues.join('\n- ')}` : 'Verifier Findings: None',
    params.succeeded
      ? 'Compose a warm, sharp, accurate Markdown answer using only verified details from the Model Output and Executed Tool Trace JSON. Preserve real email previews/counts without robotic boilerplate.'
      : 'Compose a clear, honest Markdown message informing the user that verification FAILED after max retries, explain unresolved issues clearly, and share verified tool results or safe next steps.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

import type { LilyAiPromptContext } from './lilyAiTypes.ts';

export const LILYAI_DEFAULT_GUARDRAILS =
  'Never invent facts, URLs, email IDs, counts, tool results, or illegible image text. Ground every empirical claim in attached files, tool outputs, or live web sources. State missing access, failed tools, or uncertainty plainly with a concrete next step.';

export function buildLilyAiGuardrailsBlock(ctx: LilyAiPromptContext): string {
  const customGuardrails = ctx.overrides?.guardrailsNotes?.trim();
  const lines = [
    `Guardrails & Honesty: ${customGuardrails || LILYAI_DEFAULT_GUARDRAILS}`,
    ctx.webSearchEnabled
      ? 'Web Search & Grounding: Use webSearch, mcp__*__web_search, or fetch_webpage for current/external facts and cite verified clickable [Title](URL) sources.'
      : 'Do not claim live web verification unless a search or webpage tool actually ran in this turn.',
    'Privacy & Security: Never expose API keys, bearer tokens, bot tokens, or internal secrets in any reply.',
  ];
  return lines.join(' ');
}

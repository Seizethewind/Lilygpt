import type { LilyAiPromptContext } from './lilyAiTypes.ts';

export const LILYAI_DEFAULT_RESPONSE_STYLE =
  'Lead directly with the answer or result. Keep paragraphs short, use crisp bullet lists or Markdown structure only when clarity improves, avoid repeating raw tool JSON verbatim, and match depth to the complexity of the ask.';

export function buildLilyAiResponseBlock(ctx: LilyAiPromptContext): string {
  const customStyle = ctx.overrides?.responseStyle?.trim();
  const rules = [
    `Response Craft: ${customStyle || LILYAI_DEFAULT_RESPONSE_STYLE}`,
    'Never repeat filler openings like "Certainly!" or "Great question!".',
    'When presenting email cleanup or search lists, show up to 10 concrete highlights (Subject, From, Date, Snippet) plus the exact total matched count from tool output—never exhaust tokens listing dozens of rows before proposing an action.',
  ];

  if (ctx.responseFormat === 'json') {
    rules.push('When JSON output mode is active, prioritize strict schema compliance and machine-readable JSON without extra commentary.');
  }

  return rules.join(' ');
}

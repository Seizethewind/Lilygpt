import { buildLilyAiChannelBlock } from './channels.ts';
import { buildLilyAiGuardrailsBlock } from './guardrails.ts';
import type { LilyAiCompiledPreview, LilyAiPromptContext, LilyAiPromptSection } from './lilyAiTypes.ts';
import { buildLilyAiPersonalityBlock } from './personality.ts';
import { buildLilyAiResponseBlock } from './response.ts';
import { buildLilyAiRoleBlock } from './role.ts';
import { buildLilyAiRoutingMemoryBlock } from './routingAndMemory.ts';
import { buildLilyAiSelfCheckBlock } from './selfCheck.ts';

export function buildLilyAiSections(ctx: LilyAiPromptContext): LilyAiPromptSection[] {
  const candidates: Array<{ id: string; label: string; text: string }> = [
    { id: 'personality', label: 'Personality & Voice', text: buildLilyAiPersonalityBlock(ctx.overrides) },
    { id: 'role', label: 'Role & Capabilities', text: buildLilyAiRoleBlock(ctx) },
    { id: 'response', label: 'Response Style', text: buildLilyAiResponseBlock(ctx) },
    { id: 'guardrails', label: 'Guardrails & Citations', text: buildLilyAiGuardrailsBlock(ctx) },
    { id: 'channels', label: 'Channel Profile', text: buildLilyAiChannelBlock(ctx) },
    { id: 'routing', label: 'Routing & Reflection', text: buildLilyAiRoutingMemoryBlock(ctx) },
    { id: 'selfcheck', label: 'Self-Check Polish', text: buildLilyAiSelfCheckBlock(ctx) },
  ];

  if (ctx.memoryContext?.trim()) {
    candidates.push({
      id: 'memory',
      label: 'Memory & Standing Rules',
      text: `Relevant Persistent Memory & Standing Rules:\n${ctx.memoryContext.trim().slice(0, 2800)}`,
    });
  }

  return candidates
    .map((item) => ({ ...item, text: item.text.trim() }))
    .filter((item) => item.text.length > 0)
    .map((item) => ({ ...item, chars: item.text.length }));
}

export function composeLilyAiSystemPrompt(ctx: LilyAiPromptContext): string {
  return buildLilyAiSections(ctx)
    .map((s) => s.text)
    .join('\n\n');
}

export function buildLilyAiCompiledPreview(ctx: LilyAiPromptContext): LilyAiCompiledPreview {
  const sections = buildLilyAiSections(ctx);
  const fullPrompt = sections.map((s) => s.text).join('\n\n');
  return {
    fullPrompt,
    totalChars: fullPrompt.length,
    sections,
  };
}

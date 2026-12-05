import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLilyAiChannelBlock } from '../LilyAi/channels.ts';
import { buildLilyAiGuardrailsBlock } from '../LilyAi/guardrails.ts';
import { hasCustomLilyAiOverrides, sanitizeLilyAiOverrides } from '../LilyAi/overrideSanitizer.ts';
import { buildLilyAiPersonalityBlock, LILYAI_TONE_PRESETS } from '../LilyAi/personality.ts';
import { buildLilyAiCompiledPreview, buildLilyAiSections, composeLilyAiSystemPrompt } from '../LilyAi/promptBuilder.ts';
import { buildLilyAiResponseBlock } from '../LilyAi/response.ts';
import { buildLilyAiRoleBlock } from '../LilyAi/role.ts';
import { buildLilyAiRoutingMemoryBlock } from '../LilyAi/routingAndMemory.ts';
import { buildLilyAiSelfCheckBlock } from '../LilyAi/selfCheck.ts';

test('personality builds base identity and honors displayName + tonePreset', () => {
  const base = buildLilyAiPersonalityBlock();
  assert.match(base, /LilyAi/);
  assert.match(base, new RegExp(LILYAI_TONE_PRESETS['warm-sharp'].directive.slice(0, 20)));

  const custom = buildLilyAiPersonalityBlock({
    displayName: 'Lily Ops',
    tonePreset: 'technical',
    personalityNotes: 'Lead with bullets.',
  });
  assert.match(custom, /Lily Ops/);
  assert.match(custom, /Technical/);
  assert.match(custom, /Lead with bullets\./);
});

test('role and response blocks adapt to engine, hasImage, and responseFormat', () => {
  const roleGemini = buildLilyAiRoleBlock({ channel: 'web', engine: 'gemini', hasImage: true });
  assert.match(roleGemini, /Gemini 4 Hydrogen/);
  assert.match(roleGemini, /image is attached/i);

  const roleLocal = buildLilyAiRoleBlock({ channel: 'local', engine: 'local-webgpu' });
  assert.match(roleLocal, /Local Browser Model/);

  const jsonResp = buildLilyAiResponseBlock({ channel: 'web', responseFormat: 'json' });
  assert.match(jsonResp, /machine-readable JSON/i);
});

test('guardrails, channels, routingAndMemory, and selfCheck emit domain directives', () => {
  assert.match(buildLilyAiGuardrailsBlock({ channel: 'web', guardrailsNotes: undefined }), /Guardrails & Honesty/i);
  const tgChannel = buildLilyAiChannelBlock({ channel: 'telegram', botUsername: 'my_lily_bot' });
  assert.match(tgChannel, /@my_lily_bot/);
  assert.match(tgChannel, /Telegram/i);

  const routing = buildLilyAiRoutingMemoryBlock({
    channel: 'web',
    mcpToolNames: ['mcp__web__search'],
    activeCustomToolNames: ['summarizeCsv'],
  });
  assert.match(routing, /mcp__web__search/);
  assert.match(routing, /summarizeCsv/);

  const checkText = buildLilyAiSelfCheckBlock({ channel: 'web', responseFormat: 'text' });
  assert.match(checkText, /verify your answer directly/i);
  const checkJson = buildLilyAiSelfCheckBlock({ channel: 'web', responseFormat: 'json' });
  assert.match(checkJson, /valid JSON/i);
});

test('overrideSanitizer clips long fields, drops invalid presets, and detects custom state', () => {
  const sanitized = sanitizeLilyAiOverrides({
    displayName: `  ${'A'.repeat(60)}  `,
    tonePreset: 'unknown-preset',
    personalityNotes: '  Keep it concise. ',
    updatedAt: ' 2026-12-05T00:00:00Z ',
  });
  assert.equal(sanitized.displayName?.length, 40);
  assert.equal(sanitized.tonePreset, undefined);
  assert.equal(sanitized.personalityNotes, 'Keep it concise.');
  assert.equal(hasCustomLilyAiOverrides(sanitized), true);
  assert.equal(hasCustomLilyAiOverrides({ tonePreset: 'warm-sharp' }), false);
});

test('promptBuilder compiles ordered sections, trims memory, and totals length accurately', () => {
  const ctx = {
    channel: 'telegram' as const,
    webSearchEnabled: true,
    memoryContext: 'Remember user prefers Celsius.',
    overrides: { displayName: 'Lily Custom', telegramChannelNotes: 'Use 3 bullet limit.' },
  };
  const sections = buildLilyAiSections(ctx);
  assert.equal(sections.some((s) => s.id === 'memory'), true);
  const full = composeLilyAiSystemPrompt(ctx);
  const preview = buildLilyAiCompiledPreview(ctx);
  assert.equal(preview.fullPrompt, full);
  assert.equal(preview.totalChars, full.length);
  assert.match(full, /Lily Custom/);
  assert.match(full, /Use 3 bullet limit\./);
});

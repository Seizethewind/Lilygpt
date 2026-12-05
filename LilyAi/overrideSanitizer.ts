import type { LilyAiProfileOverrides, LilyAiTonePreset } from './lilyAiTypes.ts';
import { LILYAI_TONE_PRESETS } from './personality.ts';

const LOCAL_STORAGE_KEY = 'lilyai.profile.overrides.v1';

function clipText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.trim().slice(0, maxLen);
  return cleaned || undefined;
}

export function sanitizeLilyAiOverrides(raw: unknown): LilyAiProfileOverrides {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const presetRaw = typeof obj.tonePreset === 'string' ? obj.tonePreset : undefined;
  const tonePreset =
    presetRaw && presetRaw in LILYAI_TONE_PRESETS ? (presetRaw as LilyAiTonePreset) : undefined;

  const out: LilyAiProfileOverrides = {};
  const displayName = clipText(obj.displayName, 40);
  if (displayName) out.displayName = displayName;
  if (tonePreset) out.tonePreset = tonePreset;

  type StringOverrideKey =
    | 'personalityNotes'
    | 'roleDirective'
    | 'responseStyle'
    | 'guardrailsNotes'
    | 'webChannelNotes'
    | 'telegramChannelNotes';
  const fields: Array<[StringOverrideKey, number]> = [
    ['personalityNotes', 600],
    ['roleDirective', 800],
    ['responseStyle', 600],
    ['guardrailsNotes', 600],
    ['webChannelNotes', 500],
    ['telegramChannelNotes', 500],
  ];
  for (const [key, limit] of fields) {
    const val = clipText(obj[key], limit);
    if (val) out[key] = val;
  }
  if (typeof obj.updatedAt === 'string' && obj.updatedAt.trim()) {
    out.updatedAt = obj.updatedAt.trim().slice(0, 40);
  }
  return out;
}

export function hasCustomLilyAiOverrides(overrides?: LilyAiProfileOverrides | null): boolean {
  if (!overrides) return false;
  return Boolean(
    overrides.displayName ||
      (overrides.tonePreset && overrides.tonePreset !== 'warm-sharp') ||
      overrides.personalityNotes ||
      overrides.roleDirective ||
      overrides.responseStyle ||
      overrides.guardrailsNotes ||
      overrides.webChannelNotes ||
      overrides.telegramChannelNotes
  );
}

export function loadLocalLilyAiOverrides(): LilyAiProfileOverrides {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeLilyAiOverrides(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveLocalLilyAiOverrides(overrides: LilyAiProfileOverrides): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = sanitizeLilyAiOverrides(overrides);
    if (!hasCustomLilyAiOverrides(clean)) {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
      return;
    }
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

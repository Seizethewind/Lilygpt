import type { LilyAiProfileOverrides } from '../../LilyAi/lilyAiTypes.ts';
import { hasCustomLilyAiOverrides, sanitizeLilyAiOverrides } from '../../LilyAi/overrideSanitizer.ts';
import { providerPoolState } from '../providerPoolState/providerPoolState.ts';

const MEMORY_PROFILES = new Map<string, LilyAiProfileOverrides>();
const profileKvKey = (uid: string) => `lilyai-profile-v1:${uid}`;

export async function loadLilyAiProfile(uid?: string): Promise<LilyAiProfileOverrides> {
  if (!uid) return {};
  const kv = providerPoolState.kv;
  if (kv) {
    try {
      const raw = await kv.get(profileKvKey(uid), 'json');
      if (raw && typeof raw === 'object') {
        const clean = sanitizeLilyAiOverrides(raw);
        MEMORY_PROFILES.set(uid, clean);
        return clean;
      }
    } catch {
      // Fall back to isolate cache if KV read fails.
    }
  }
  return MEMORY_PROFILES.get(uid) ?? {};
}

export async function saveLilyAiProfile(uid: string, raw: unknown): Promise<LilyAiProfileOverrides> {
  const clean = sanitizeLilyAiOverrides({
    ...(raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}),
    updatedAt: new Date().toISOString(),
  });
  if (!hasCustomLilyAiOverrides(clean)) {
    return resetLilyAiProfile(uid);
  }
  MEMORY_PROFILES.set(uid, clean);
  const kv = providerPoolState.kv;
  if (kv) {
    await kv.put(profileKvKey(uid), JSON.stringify(clean));
  }
  return clean;
}

export async function resetLilyAiProfile(uid: string): Promise<LilyAiProfileOverrides> {
  MEMORY_PROFILES.delete(uid);
  const kv = providerPoolState.kv;
  if (kv) {
    if (kv.delete) await kv.delete(profileKvKey(uid)).catch(() => {});
    else await kv.put(profileKvKey(uid), JSON.stringify({})).catch(() => {});
  }
  return {};
}

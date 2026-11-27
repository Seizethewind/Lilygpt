import type { EpisodicExample } from '../agentTypes/agentTypes.ts';

export function loadEpisodicMemory(): EpisodicExample[] {
  try {
    const raw = window.localStorage.getItem('lilyai.episodic.v1');
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is EpisodicExample =>
        Boolean(item) &&
        typeof item.prompt === 'string' &&
        typeof item.verifiedAnswer === 'string'
    );
  } catch {
    return [];
  }
}

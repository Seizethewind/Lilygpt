import type { EpisodicExample } from '../agentTypes/agentTypes.ts';

export function saveEpisodicMemory(examples: EpisodicExample[]): void {
  try {
    const trimmed = examples.slice(-16);
    window.localStorage.setItem('lilyai.episodic.v1', JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors cleanly
  }
}

import type { EpisodicExample } from '../agentTypes/agentTypes.ts';
import { extractMemoryKeywords } from '../searchEpisodicMemory/searchEpisodicMemory.ts';

export function appendEpisodicExample(
  existing: EpisodicExample[],
  incoming: EpisodicExample
): EpisodicExample[] {
  const normalizedPrompt = incoming.prompt.trim().toLowerCase();
  const keywords = incoming.keywords?.length
    ? incoming.keywords
    : extractMemoryKeywords(`${incoming.prompt} ${incoming.lesson ?? ''} ${incoming.toolName ?? ''}`);

  const enriched: EpisodicExample = { ...incoming, keywords };
  const filtered = existing.filter(
    (item) => item.prompt.trim().toLowerCase() !== normalizedPrompt
  );
  return [...filtered, enriched].slice(-100);
}

export function saveEpisodicMemory(examples: EpisodicExample[]): void {
  try {
    const trimmed = examples.slice(-100);
    window.localStorage.setItem('lilyai.episodic.v1', JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors cleanly
  }
}

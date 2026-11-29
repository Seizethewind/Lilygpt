import type { EpisodicExample, TraceStep } from '../agentTypes/agentTypes.ts';
import { recallPersistentMemory } from '../historyApiService/historyApiService.ts';
import type { RecalledMemoryItem } from '../historyTypes/historyTypes.ts';

export interface PreparedMemoryRecall {
  mergedEpisodic: EpisodicExample[];
  memoryContextText: string;
  recallTrace: TraceStep | null;
}

function formatRecallLine(item: RecalledMemoryItem): string {
  if (item.source_kind === 'research') {
    return `[Past Research] Query: "${item.prompt}" -> Summary: ${item.content.slice(0, 320)}`;
  }
  if (item.memory_type === 'error_avoidance') {
    return `[Avoid Past Error] Task: "${item.prompt}" -> Lesson: ${item.lesson || item.content}`;
  }
  return `[Verified Lesson] Task: "${item.prompt}" -> Verified: ${item.lesson || item.content}`;
}

export async function prepareTurnMemoryContext(
  query: string,
  localEpisodic: EpisodicExample[]
): Promise<PreparedMemoryRecall> {
  const clean = query.trim();
  if (!clean) {
    return { mergedEpisodic: localEpisodic, memoryContextText: '', recallTrace: null };
  }

  const recalled = await recallPersistentMemory(clean, 5);
  if (!recalled.configured || recalled.items.length === 0) {
    return { mergedEpisodic: localEpisodic, memoryContextText: '', recallTrace: null };
  }

  const existingIds = new Set(localEpisodic.map((e) => e.id));
  const cloudAsEpisodic: EpisodicExample[] = recalled.items
    .filter((i) => i.source_kind === 'memory' && !existingIds.has(i.id))
    .map((i) => ({
      id: i.id,
      prompt: i.prompt,
      toolName: i.tool_name ?? undefined,
      verifiedAnswer: i.content,
      lesson: i.lesson ?? undefined,
      wasCorrection: i.memory_type === 'error_avoidance',
      createdAt: i.created_at,
    }));

  const lessonCount = recalled.items.filter((i) => i.source_kind === 'memory').length;
  const researchCount = recalled.items.filter((i) => i.source_kind === 'research').length;
  const memoryContextText = recalled.items.map(formatRecallLine).join('\n');

  const summaryParts = [
    lessonCount > 0 ? `${lessonCount} lesson${lessonCount === 1 ? '' : 's'}` : '',
    researchCount > 0 ? `${researchCount} research brief${researchCount === 1 ? '' : 's'}` : '',
  ].filter(Boolean);

  return {
    mergedEpisodic: [...cloudAsEpisodic, ...localEpisodic],
    memoryContextText,
    recallTrace: {
      id: `recall-${Date.now()}`,
      type: 'search',
      label: `Memory Recall · ${summaryParts.join(' · ')}`,
      detail: recalled.items.map((i) => i.prompt.slice(0, 72)).join(' | '),
      status: 'completed',
    },
  };
}

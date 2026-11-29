import type { GroundingSource } from '../agentTypes/agentTypes.ts';

const URL_PATTERN = /https?:\/\/[^\s<>"'`)\]]+/gi;

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractTurnUrls(params: {
  promptText: string;
  assistantText: string;
  sources: GroundingSource[];
}): Array<{ url: string; title?: string; sourceType: 'web_search' | 'user_prompt' | 'tool_fetch' }> {
  const seen = new Set<string>();
  const collected: Array<{ url: string; title?: string; sourceType: 'web_search' | 'user_prompt' | 'tool_fetch' }> = [];

  const pushUrl = (raw: string, title: string | undefined, sourceType: 'web_search' | 'user_prompt' | 'tool_fetch') => {
    const clean = raw.trim().replace(/[),.;]+$/, '');
    if (!isSafeHttpUrl(clean) || seen.has(clean)) return;
    seen.add(clean);
    collected.push({ url: clean, title, sourceType });
  };

  for (const src of params.sources) {
    if (src?.url) pushUrl(src.url, src.title, 'web_search');
  }

  for (const match of params.promptText.match(URL_PATTERN) ?? []) {
    pushUrl(match, undefined, 'user_prompt');
  }

  for (const match of params.assistantText.match(URL_PATTERN) ?? []) {
    pushUrl(match, undefined, 'tool_fetch');
  }

  return collected.slice(0, 20);
}

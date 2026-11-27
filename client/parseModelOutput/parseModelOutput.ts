export function parseModelOutput(rawText: string): {
  thinking: string;
  answer: string;
  toolCalls: Array<{ name: string; arguments: Record<string, unknown> }>;
} {
  let working = rawText;
  const thinkMatches = Array.from(working.matchAll(/<think>([\s\S]*?)<\/think>/gi));
  const thinking = thinkMatches.map((m) => m[1].trim()).filter(Boolean).join('\n\n');
  working = working.replace(/<think>[\s\S]*?<\/think>/gi, '');

  const unclosedThinkIdx = working.indexOf('<think>');
  let partialThinking = '';
  if (unclosedThinkIdx >= 0) {
    partialThinking = working.slice(unclosedThinkIdx + 7).trim();
    working = working.slice(0, unclosedThinkIdx);
  }

  const toolCalls: Array<{ name: string; arguments: Record<string, unknown> }> = [];
  const toolTagMatches = Array.from(working.matchAll(/<tool_call>([\s\S]*?)<\/tool_call>/gi));

  for (const match of toolTagMatches) {
    try {
      const parsed = JSON.parse(match[1].trim()) as {
        name?: unknown;
        arguments?: unknown;
      };
      if (typeof parsed.name === 'string' && parsed.name.trim()) {
        toolCalls.push({
          name: parsed.name.trim(),
          arguments:
            parsed.arguments && typeof parsed.arguments === 'object'
              ? (parsed.arguments as Record<string, unknown>)
              : {},
        });
      }
    } catch {
      // Ignore malformed partial JSON while still streaming
    }
  }

  const cleanedAnswer = working
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
    .replace(/<tool_call>[\s\S]*$/gi, '')
    .trim();

  return {
    thinking: [thinking, partialThinking].filter(Boolean).join('\n\n'),
    answer: cleanedAnswer,
    toolCalls,
  };
}

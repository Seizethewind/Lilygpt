import type { AttachedDocument } from '../agentTypes/agentTypes.ts';
import { evaluateLocalMath } from '../evaluateLocalMath/evaluateLocalMath.ts';

export function runBuiltInClientTool(
  name: string,
  args: Record<string, unknown>,
  documents: AttachedDocument[]
): { output: Record<string, unknown>; summary: string } {
  if (name === 'evaluateMath') {
    const result = evaluateLocalMath(String(args.expression ?? ''));
    return { output: result, summary: `${result.expression} = ${result.value}` };
  }

  if (name === 'searchSessionDocuments') {
    const query = String(args.query ?? '').trim().toLowerCase();
    const matches: Array<{ documentName: string; line: number; excerpt: string }> = [];

    for (const doc of documents) {
      if (!doc.textContent || !query) continue;
      const lines = doc.textContent.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(query)) {
          matches.push({
            documentName: doc.name,
            line: i + 1,
            excerpt: lines[i].trim().slice(0, 220),
          });
          if (matches.length >= 10) break;
        }
      }
    }

    return {
      output: { query, matchCount: matches.length, matches },
      summary: `Found ${matches.length} excerpt(s) matching "${query}"`,
    };
  }

  if (name === 'structureChecklist') {
    const title = String(args.title ?? 'Action Plan');
    const items = Array.isArray(args.items) ? args.items.map(String) : [];
    const normalized = items.map((item, idx) => ({ step: idx + 1, task: item.trim() }));
    return {
      output: { title, totalSteps: normalized.length, items: normalized },
      summary: `Structured ${normalized.length} step(s) for "${title}"`,
    };
  }

  throw new Error(`Unknown built-in tool: ${name}`);
}

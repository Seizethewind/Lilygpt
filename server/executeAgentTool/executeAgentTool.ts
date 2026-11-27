import { evaluateMathExpression } from '../evaluateMathExpression/evaluateMathExpression.ts';
import { searchDocumentText } from '../searchDocumentText/searchDocumentText.ts';
import type { ServerAttachedDocument } from '../serverTypes/serverTypes.ts';

export function executeAgentTool(
  name: string,
  args: Record<string, unknown>,
  documents: ServerAttachedDocument[]
): { output: Record<string, unknown>; summary: string } {
  if (name === 'evaluateMath') {
    const expression = String(args.expression ?? '');
    const result = evaluateMathExpression(expression);
    return {
      output: result,
      summary: `${result.expression} = ${result.value}`,
    };
  }

  if (name === 'searchSessionDocuments') {
    const query = String(args.query ?? '');
    const matches = searchDocumentText(documents, query);
    return {
      output: { query, matchCount: matches.length, matches },
      summary: `Found ${matches.length} excerpt(s) matching "${query}"`,
    };
  }

  if (name === 'structureChecklist') {
    const title = String(args.title ?? 'Action Plan');
    const rawItems = Array.isArray(args.items) ? args.items.map(String) : [];
    const normalized = rawItems.map((item, idx) => ({
      step: idx + 1,
      task: item.trim(),
    }));
    return {
      output: { title, totalSteps: normalized.length, items: normalized },
      summary: `Structured ${normalized.length} step(s) for "${title}"`,
    };
  }

  throw new Error(`Unsupported tool invocation: ${name}`);
}

import type { ServerAttachedDocument } from '../serverTypes/serverTypes.ts';

export function searchDocumentText(
  documents: ServerAttachedDocument[],
  query: string
): Array<{ documentName: string; line: number; excerpt: string }> {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return [];
  }

  const matches: Array<{ documentName: string; line: number; excerpt: string }> = [];

  for (const doc of documents) {
    if (!doc.textContent) {
      continue;
    }
    const lines = doc.textContent.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(needle)) {
        matches.push({
          documentName: doc.name,
          line: i + 1,
          excerpt: lines[i].trim().slice(0, 240),
        });
        if (matches.length >= 12) {
          return matches;
        }
      }
    }
  }

  return matches;
}

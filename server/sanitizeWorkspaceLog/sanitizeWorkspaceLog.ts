const STOP_WORDS = new Set([
  'about', 'after', 'again', 'could', 'every', 'first', 'found', 'from', 'have',
  'into', 'just', 'like', 'make', 'more', 'most', 'need', 'only', 'other', 'should',
  'some', 'such', 'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they',
  'this', 'those', 'through', 'using', 'very', 'want', 'what', 'when', 'where',
  'which', 'while', 'with', 'would', 'your',
]);

/**
 * Strips raw private payload blocks (e.g. email bodies or Drive JSON blobs) before persistence.
 */
export function sanitizeLogText(raw: string | null | undefined, maxLen = 480): string {
  if (!raw) return '';
  const redacted = raw
    .replace(/```json[\s\S]*?```/gi, '[structured payload omitted]')
    .replace(/(body|payload|rawContent|base64Data)\s*[:=]\s*["'][^"']{40,}["']/gi, '$1: "[redacted]"')
    .replace(/\s+/g, ' ')
    .trim();
  return redacted.slice(0, maxLen);
}

export function extractKeywords(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9_]{3,}/g) ?? [];
  const seen = new Set<string>();
  for (const token of matches) {
    if (!STOP_WORDS.has(token) && seen.size < 16) {
      seen.add(token);
    }
  }
  return Array.from(seen);
}

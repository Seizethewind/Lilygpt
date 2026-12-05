import type { AgentResponseFormat, ServerAttachedDocument } from '../serverTypes/serverTypes.ts';

const JSON_INTENT_RE =
  /\b(to\s+json|image\s*to\s*json|extract\s+(?:as\s+)?json|convert\s+(?:to\s+)?json|return\s+json|json\s+format|structured\s+json)\b/i;

export function isImageMimeType(mimeType?: string): boolean {
  return Boolean(mimeType && mimeType.trim().toLowerCase().startsWith('image/'));
}

export function hasImageAttachment(documents: ServerAttachedDocument[]): boolean {
  return documents.some((doc) => isImageMimeType(doc.mimeType) && Boolean(doc.base64Data));
}

export function stripJsonCommandPrefix(text: string): { isJsonCommand: boolean; cleanedPrompt: string } {
  const trimmed = text.trim();
  const match = trimmed.match(/^\/json(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/i);
  if (!match) {
    return { isJsonCommand: false, cleanedPrompt: trimmed };
  }
  const rest = (match[1] ?? '').trim();
  return {
    isJsonCommand: true,
    cleanedPrompt:
      rest || 'Extract all structured information, visible text, entities, and key attributes from this image.',
  };
}

export function detectJsonOutputIntent(text: string): boolean {
  const { isJsonCommand } = stripJsonCommandPrefix(text);
  return isJsonCommand || JSON_INTENT_RE.test(text);
}

export function resolveResponseFormat(
  text: string,
  documents: ServerAttachedDocument[],
  explicit?: AgentResponseFormat
): AgentResponseFormat {
  if (explicit === 'json') return 'json';
  if (hasImageAttachment(documents) && detectJsonOutputIntent(text)) return 'json';
  return 'text';
}

export function buildImageJsonSystemContract(userRequest: string): string {
  const { cleanedPrompt } = stripJsonCommandPrefix(userRequest);
  const customHint = cleanedPrompt.slice(0, 300).replace(/"/g, "'");
  return [
    'JSON OUTPUT MODE IS ACTIVE.',
    'Analyze the image carefully without inventing illegible values (use null or [] when uncertain).',
    'Respond with ONLY a single valid JSON object wrapped in a ```json code block and zero prose outside it.',
    'Required top-level JSON schema:',
    '{"summary":"concise description","category":"scene or document type","objects":[{"name":"item","details":"visual notes"}],"extracted_text":["visible text lines"],"colors":["dominant colors"],"tags":["keywords"],"custom_fields":{},"confidence_notes":"clarity or uncertainty notes"}',
    customHint
      ? `Populate "custom_fields" to specifically answer the user request: "${customHint}".`
      : 'Use "custom_fields" for any domain-specific fields present in the image (e.g. receipt totals, dates, UI labels).',
  ].join(' ');
}

function findBalancedJson(input: string): string | null {
  const startIdx = input.search(/[\[{]/);
  if (startIdx < 0) return null;
  const openChar = input[startIdx];
  const closeChar = openChar === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return input.slice(startIdx, i + 1);
    }
  }
  return null;
}

export function extractAndFormatJson(rawText: string): {
  validJson: string;
  parsedOk: boolean;
  previewMarkdown: string;
} {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenceMatch?.[1]?.trim(), trimmed, findBalancedJson(trimmed)].filter(
    (item): item is string => Boolean(item)
  );

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const validJson = JSON.stringify(parsed, null, 2);
      const preview =
        validJson.length <= 1500
          ? `\`\`\`json\n${validJson}\n\`\`\``
          : `\`\`\`json\n${validJson.slice(0, 1420)}\n// ... full JSON attached in image-analysis.json\n\`\`\``;
      return { validJson, parsedOk: true, previewMarkdown: preview };
    } catch {
      // Try next candidate
    }
  }

  const validJson = JSON.stringify(
    {
      summary: trimmed || 'Empty response from vision model.',
      parse_error: 'Model response could not be parsed as strict JSON.',
    },
    null,
    2
  );
  const previewMarkdown = `⚠️ Model did not return strict JSON; attached fallback \`.json\` file.\n\n\`\`\`json\n${validJson.slice(0, 1200)}\n\`\`\``;
  return { validJson, parsedOk: false, previewMarkdown };
}

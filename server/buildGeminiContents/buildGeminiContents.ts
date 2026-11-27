import type { Content, Part } from '@google/genai';
import type {
  ServerAttachedDocument,
  ServerChatMessage,
} from '../serverTypes/serverTypes.ts';

export function buildGeminiContents(
  messages: ServerChatMessage[],
  documents: ServerAttachedDocument[]
): Content[] {
  const contents: Content[] = [];

  if (documents.length > 0) {
    const docParts: Part[] = [];
    for (const doc of documents) {
      if (doc.textContent) {
        const truncated = doc.textContent.slice(0, 60000);
        docParts.push({
          text: `Attached Document: ${doc.name} (${doc.mimeType})\n---\n${truncated}\n---`,
        });
      } else if (doc.base64Data) {
        docParts.push({ text: `Attached File: ${doc.name}` });
        docParts.push({
          inlineData: {
            mimeType: doc.mimeType,
            data: doc.base64Data,
          },
        });
      }
    }

    if (docParts.length > 0) {
      contents.push({ role: 'user', parts: docParts });
      contents.push({
        role: 'model',
        parts: [{ text: 'I have received the attached session documents and will reference them accurately.' }],
      });
    }
  }

  for (const message of messages) {
    if (!message.content.trim()) {
      continue;
    }
    contents.push({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    });
  }

  return contents;
}

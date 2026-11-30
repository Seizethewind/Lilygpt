import type { AttachedDocument, ComputeEngineMode } from '../agentTypes/agentTypes.ts';

const WORKSPACE_INTENT_RE =
  /\b(gmail|e-?mail|mail|inbox|spam|trash|promotions|unread|older_than|drive|backup|folder)\b/i;

export function shouldRouteToSpecialist(params: {
  documents: AttachedDocument[];
  webSearchEnabled: boolean;
  promptText?: string;
  engineMode?: ComputeEngineMode;
}): { useSpecialist: boolean; reason: string } {
  const hasPdfOrMedia = params.documents.some(
    (doc) =>
      doc.mimeType === 'application/pdf' ||
      doc.mimeType.startsWith('image/') ||
      doc.name.toLowerCase().endsWith('.pdf') ||
      Boolean(doc.base64Data)
  );

  if (hasPdfOrMedia && params.webSearchEnabled) {
    return { useSpecialist: true, reason: 'PDF / media & Web Search' };
  }
  if (hasPdfOrMedia) {
    return { useSpecialist: true, reason: 'PDF / media attachment' };
  }
  if (params.webSearchEnabled) {
    return { useSpecialist: true, reason: 'Web search enabled' };
  }
  if (
    params.engineMode !== 'local-webgpu' &&
    params.promptText &&
    WORKSPACE_INTENT_RE.test(params.promptText)
  ) {
    return { useSpecialist: true, reason: 'Gmail / Drive tools' };
  }
  return { useSpecialist: false, reason: 'Local text & memory' };
}

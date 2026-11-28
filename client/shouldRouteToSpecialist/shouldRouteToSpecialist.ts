import type { AttachedDocument } from '../agentTypes/agentTypes.ts';

export function shouldRouteToSpecialist(params: {
  documents: AttachedDocument[];
  webSearchEnabled: boolean;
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
  return { useSpecialist: false, reason: 'Local text & memory' };
}

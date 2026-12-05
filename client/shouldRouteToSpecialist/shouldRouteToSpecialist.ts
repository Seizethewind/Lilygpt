import type { AttachedDocument, ChatMessage, ComputeEngineMode } from '../agentTypes/agentTypes.ts';

const WORKSPACE_INTENT_RE =
  /https?:\/\/[^\s]+|\b(gmail|e-?mail|mails?|inbox|spam|trash|promotions|unread|older_than|reply|draft|archive|drive|backup|folder|calendar|events?|meetings?|schedule|agenda|tasks?|to-?dos?|reminders?|deadline|webpage|website|article|mcp|discord|telegram|tg|webhook|notifications?|pairing|github|repo|repository|branch|commit|pull\s*request|sandbox|find_tools|use_tool|web_extract|web_map|uma(?:musume)?)\b|\b(clean\s*up|cleanup|delete|trash|remove|scan|list|find|check|reschedule|book|search)\b.{0,40}\b(messages?|30\s*d(?:ays?)?|older\s+than|files?|events?|tasks?|tools?|alerts?|telegram|connection|bot|memory|memories|code|repo)\b/i;

function hasRecentWorkspaceContext(messages?: ChatMessage[]): boolean {
  if (!messages?.length) return false;
  return messages.slice(-4).some(
    (m) =>
      WORKSPACE_INTENT_RE.test(m.content) ||
      m.traceSteps.some((t) => /\b(gmail|drive|calendar|tasks|webpage|telegram|mcp)/i.test(t.label)) ||
      (m.pendingToolProposals ?? []).some((p) => /^(gmail|drive|calendar|tasks|telegram|mcp)_/i.test(p.name))
  );
}

export function shouldRouteToSpecialist(params: {
  documents: AttachedDocument[];
  webSearchEnabled: boolean;
  promptText?: string;
  engineMode?: ComputeEngineMode;
  recentMessages?: ChatMessage[];
  isOnline?: boolean;
}): { useSpecialist: boolean; reason: string } {
  const online = params.isOnline ?? (typeof navigator === 'undefined' ? true : navigator.onLine);
  if (!online) {
    return { useSpecialist: false, reason: 'Offline local mode' };
  }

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
    ((params.promptText && WORKSPACE_INTENT_RE.test(params.promptText)) ||
      hasRecentWorkspaceContext(params.recentMessages))
  ) {
    return { useSpecialist: true, reason: 'Workspace, Calendar, Tasks, or URL tools' };
  }
  return { useSpecialist: false, reason: 'Local text & memory' };
}

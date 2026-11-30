import { executeAgentTool } from '../executeAgentTool/executeAgentTool.ts';
import { executeWorkspaceReadTool } from '../executeWorkspaceReadTool/executeWorkspaceReadTool.ts';
import { searchWebWithGemini } from '../searchWebWithGemini/searchWebWithGemini.ts';
import type {
  ServerAttachedDocument,
  ServerGroundingSource,
  ServerWorkspaceProposal,
} from '../serverTypes/serverTypes.ts';

const PROPOSAL_TOOLS = new Set(['gmail_send', 'gmail_trash', 'gmail_delete_trash', 'drive_backup', 'drive_delete']);
const READ_WORKSPACE_TOOLS = new Set(['gmail_scan', 'drive_list', 'drive_read_backup']);

function describeProposal(toolName: string, args: Record<string, unknown>): string {
  const count =
    typeof args.matchedCount === 'number'
      ? args.matchedCount
      : Array.isArray(args.messageIds)
        ? args.messageIds.length
        : 0;

  if (toolName === 'gmail_send') {
    return `Send email to ${String(args.to ?? 'recipient')} — "${String(args.subject ?? '(No subject)')}"`;
  }
  if (toolName === 'gmail_trash') {
    return count > 0 ? `Move ${count} Gmail message(s) to Trash` : 'Move matching Gmail messages to Trash';
  }
  if (toolName === 'gmail_delete_trash') {
    return count > 0
      ? `Permanently delete ${count} Gmail Trash message(s) (irreversible)`
      : 'Permanently delete matching Gmail Trash messages (irreversible)';
  }
  if (toolName === 'drive_backup') {
    return args.overwriteFileId
      ? `Overwrite Google Drive backup (${String(args.overwriteFileId)})`
      : 'Save new workspace backup to Google Drive Lilygpt folder';
  }
  return `Delete Google Drive backup ${String(args.fileName ?? args.fileId ?? '')}`.trim();
}

async function enrichGmailDeleteArgs(params: {
  toolName: string;
  args: Record<string, unknown>;
  googleAccessToken?: string;
  previewCache?: Map<string, Record<string, unknown>>;
}): Promise<{ enriched: Record<string, unknown>; emptyMatch: boolean }> {
  const enriched: Record<string, unknown> = { ...params.args };
  const ids = Array.isArray(params.args.messageIds)
    ? params.args.messageIds.map(String).filter(Boolean)
    : [];
  let query = typeof params.args.query === 'string' ? params.args.query.trim() : '';

  const cachedPreviews = ids
    .map((id) => params.previewCache?.get(id))
    .filter((item): item is Record<string, unknown> => Boolean(item));

  if (cachedPreviews.length > 0) {
    enriched.previews = cachedPreviews.slice(0, 15);
    enriched.matchedCount = ids.length;
    if (!query && typeof params.previewCache?.get('__lastQuery')?.query === 'string') {
      enriched.query = params.previewCache.get('__lastQuery')!.query;
    }
    return { enriched, emptyMatch: false };
  }

  if (params.googleAccessToken) {
    const isTrash = params.toolName === 'gmail_delete_trash';
    if (!query && ids.length === 0) {
      query = isTrash ? 'in:trash older_than:30d' : 'older_than:30d -in:trash';
    }
    if (query) {
      const safeFilter = isTrash && !/\bin:trash\b/i.test(query) ? `in:trash ${query}` : query;
      const scan = await executeWorkspaceReadTool(
        'gmail_scan',
        { customFilter: safeFilter, maxResults: 100 },
        params.googleAccessToken
      );
      const scannedIds = Array.isArray(scan.output.matchedIds)
        ? (scan.output.matchedIds as string[])
        : [];
      const scannedPreviews = Array.isArray(scan.output.previews)
        ? (scan.output.previews as Array<Record<string, unknown>>)
        : [];
      if (ids.length === 0 && scannedIds.length === 0) {
        return { enriched, emptyMatch: true };
      }
      enriched.query = String(scan.output.query ?? safeFilter);
      if (ids.length === 0) enriched.messageIds = scannedIds;
      enriched.matchedCount = ids.length > 0 ? ids.length : scannedIds.length;
      enriched.previews = scannedPreviews.slice(0, 15);
      return { enriched, emptyMatch: false };
    }
  }

  if (ids.length === 0 && !query) {
    return { enriched, emptyMatch: true };
  }
  enriched.matchedCount = ids.length;
  return { enriched, emptyMatch: false };
}

export async function dispatchSpecialistToolCall(params: {
  toolName: string;
  args: Record<string, unknown>;
  documents: ServerAttachedDocument[];
  googleAccessToken?: string;
  previewCache?: Map<string, Record<string, unknown>>;
  onProposal: (proposal: ServerWorkspaceProposal) => void;
  onSources?: (sources: ServerGroundingSource[]) => void;
}): Promise<{ output: Record<string, unknown>; summary: string }> {
  const { toolName, args } = params;

  if (toolName === 'webSearch') {
    const query = String(args.query ?? '').trim();
    const res = await searchWebWithGemini(query);
    if (res.sources.length > 0 && params.onSources) params.onSources(res.sources);
    return {
      output: { query, summary: res.summary, sources: res.sources },
      summary: `Web search returned ${res.sources.length} source(s)`,
    };
  }

  if (PROPOSAL_TOOLS.has(toolName)) {
    let finalArgs = args;
    if (toolName === 'gmail_trash' || toolName === 'gmail_delete_trash') {
      const res = await enrichGmailDeleteArgs({
        toolName,
        args,
        googleAccessToken: params.googleAccessToken,
        previewCache: params.previewCache,
      });
      if (res.emptyMatch) {
        return {
          output: { status: 'no_matches', message: 'No matching Gmail messages were found to delete.' },
          summary: 'No matching Gmail messages found',
        };
      }
      finalArgs = res.enriched;
    }

    const proposal: ServerWorkspaceProposal = {
      toolName: toolName as ServerWorkspaceProposal['toolName'],
      targetRuntime: toolName.startsWith('gmail_') ? 'gmail-action' : 'drive-action',
      description: describeProposal(toolName, finalArgs),
      args: finalArgs,
    };
    params.onProposal(proposal);
    return {
      output: {
        status: 'pending_user_approval',
        toolName,
        description: proposal.description,
        matchedCount: finalArgs.matchedCount,
        instruction: 'An approval card with detailed previews is shown to the user. Summarize the matched emails clearly (Subject, From, Date, Snippet) and tell them to review and click Approve & Run.',
      },
      summary: `Queued approval card: ${proposal.description}`,
    };
  }

  if (READ_WORKSPACE_TOOLS.has(toolName)) {
    const res = await executeWorkspaceReadTool(toolName, args, params.googleAccessToken);
    if (toolName === 'gmail_scan' && params.previewCache) {
      const previews = Array.isArray(res.output.previews)
        ? (res.output.previews as Array<Record<string, unknown>>)
        : [];
      for (const item of previews) {
        if (typeof item.id === 'string') params.previewCache.set(item.id, item);
      }
      if (typeof res.output.query === 'string') {
        params.previewCache.set('__lastQuery', { query: res.output.query });
      }
    }
    return res;
  }

  return executeAgentTool(toolName, args, params.documents);
}

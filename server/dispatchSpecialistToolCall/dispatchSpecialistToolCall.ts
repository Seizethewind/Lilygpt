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
  if (toolName === 'gmail_send') {
    return `Send email to ${String(args.to ?? 'recipient')} — "${String(args.subject ?? '(No subject)')}"`;
  }
  if (toolName === 'gmail_trash') {
    const count = Array.isArray(args.messageIds) ? args.messageIds.length : 0;
    return `Move ${count} Gmail message(s) to Trash`;
  }
  if (toolName === 'gmail_delete_trash') {
    const count = Array.isArray(args.messageIds) ? args.messageIds.length : 0;
    return `Permanently delete ${count} Gmail Trash message(s) (irreversible)`;
  }
  if (toolName === 'drive_backup') {
    return args.overwriteFileId
      ? `Overwrite Google Drive backup (${String(args.overwriteFileId)})`
      : 'Save new workspace backup to Google Drive Lilygpt folder';
  }
  return `Delete Google Drive backup ${String(args.fileName ?? args.fileId ?? '')}`.trim();
}

export async function dispatchSpecialistToolCall(params: {
  toolName: string;
  args: Record<string, unknown>;
  documents: ServerAttachedDocument[];
  googleAccessToken?: string;
  onProposal: (proposal: ServerWorkspaceProposal) => void;
  onSources?: (sources: ServerGroundingSource[]) => void;
}): Promise<{ output: Record<string, unknown>; summary: string }> {
  const { toolName, args } = params;

  if (toolName === 'webSearch') {
    const query = String(args.query ?? '').trim();
    const res = await searchWebWithGemini(query);
    if (res.sources.length > 0 && params.onSources) {
      params.onSources(res.sources);
    }
    return {
      output: { query, summary: res.summary, sources: res.sources },
      summary: `Web search returned ${res.sources.length} source(s)`,
    };
  }

  if (PROPOSAL_TOOLS.has(toolName)) {
    const proposal: ServerWorkspaceProposal = {
      toolName: toolName as ServerWorkspaceProposal['toolName'],
      targetRuntime: toolName.startsWith('gmail_') ? 'gmail-action' : 'drive-action',
      description: describeProposal(toolName, args),
      args,
    };
    params.onProposal(proposal);
    return {
      output: {
        status: 'pending_user_approval',
        toolName,
        description: proposal.description,
        instruction: 'An approval card is now shown to the user. Inform them to review and click Approve & Run.',
      },
      summary: `Queued approval card: ${proposal.description}`,
    };
  }

  if (READ_WORKSPACE_TOOLS.has(toolName)) {
    return executeWorkspaceReadTool(toolName, args, params.googleAccessToken);
  }

  return executeAgentTool(toolName, args, params.documents);
}

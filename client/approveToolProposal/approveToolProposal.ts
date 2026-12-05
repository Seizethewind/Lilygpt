import type { AgentSession, CustomTool, PendingToolProposal, VirtualFileEntry, WorkspaceBackupBundle } from '../agentTypes/agentTypes.ts';
import { buildProposalAlertSummary } from '../buildTaskAlertSummary/buildTaskAlertSummary.ts';
import { executeExtendedProposal } from '../executeExtendedProposal/executeExtendedProposal.ts';
import { executeHybridTool } from '../executeHybridTool/executeHybridTool.ts';
import { executeTelegramProposal } from '../telegram/telegramSlashCommand.ts';
import { runGoogleDriveAction } from '../googleDriveService/googleDriveService.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';
import { recordTurnHistory } from '../historyApiService/historyApiService.ts';
import { executeMcpProposal } from '../mcpClientService/mcpClientService.ts';

async function executeWorkspaceProposal(params: {
  proposal: PendingToolProposal;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  buildBackupBundle: () => WorkspaceBackupBundle;
}): Promise<string> {
  const token = params.getAccessToken();
  if (!token) {
    throw new Error('Google access token expired. Sign in again in Settings > Account.');
  }

  const args = params.proposal.sampleArgs;
  try {
    if (params.proposal.name === 'gmail_send') {
      const res = await runGoogleGmailAction({
        mode: 'send',
        token,
        to: String(args.to ?? ''),
        subject: String(args.subject ?? '(No subject)'),
        body: String(args.body ?? ''),
      });
      return `[Gmail Sent]\nMessage ID: ${res.messageId ?? 'ok'}\nTo: ${String(args.to ?? '')}`;
    }

    if (params.proposal.name === 'gmail_trash') {
      const ids = Array.isArray(args.messageIds) ? args.messageIds.map(String).filter(Boolean) : [];
      const query = typeof args.query === 'string' ? args.query : undefined;
      const res = await runGoogleGmailAction({ mode: 'trash', token, messageIds: ids, query });
      return `[Gmail Trash]\nMoved ${res.trashedCount ?? 0} message(s) to Trash.`;
    }

    if (params.proposal.name === 'gmail_delete_trash') {
      const ids = Array.isArray(args.messageIds) ? args.messageIds.map(String).filter(Boolean) : [];
      const query = typeof args.query === 'string' ? args.query : undefined;
      const res = await runGoogleGmailAction({ mode: 'deletePermanent', token, messageIds: ids, query });
      return `[Gmail Trash Deleted Permanently]\nPermanently deleted ${res.deletedCount ?? 0} message(s) from Trash.`;
    }

    if (params.proposal.name === 'drive_backup') {
      const res = await runGoogleDriveAction({
        mode: 'upload',
        token,
        bundle: params.buildBackupBundle(),
        overwriteFileId: typeof args.overwriteFileId === 'string' ? args.overwriteFileId : undefined,
      });
      return `[Google Drive Backup]\nSaved "${res.uploaded?.name ?? 'backup.json'}" (ID: ${res.uploaded?.id ?? 'ok'})`;
    }

    if (params.proposal.name === 'drive_delete') {
      const fileId = String(args.fileId ?? '');
      await runGoogleDriveAction({ mode: 'delete', token, fileId });
      return `[Google Drive Delete]\nDeleted file ID: ${fileId}`;
    }

    const extendedResult = await executeExtendedProposal(params.proposal, token);
    if (extendedResult !== null) return extendedResult;
  } catch (err) {
    if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
      params.invalidateToken();
      throw new Error('Google access token expired. Sign in again in Settings > Account.');
    }
    throw err;
  }

  throw new Error(`Unsupported workspace proposal: ${params.proposal.name}`);
}

export async function approveToolProposal(params: {
  messageId: string;
  proposal: PendingToolProposal;
  editedCode: string;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  buildBackupBundle: () => WorkspaceBackupBundle;
  onSaveTool: (tool: CustomTool) => void;
  onVirtualFilesUpdated: (files: VirtualFileEntry[]) => void;
  updateSession: (updater: (session: AgentSession) => AgentSession) => void;
  onNotifyResult?: (kind: 'Complete' | 'Failed', title: string, detail: string, bullets?: string[]) => void;
}): Promise<void> {
  const startedAt = Date.now();
  let executionOutput = '';

  try {
    if (['gmail-action', 'drive-action', 'calendar-action', 'tasks-action'].includes(params.proposal.targetRuntime)) {
      executionOutput = await executeWorkspaceProposal({
        proposal: params.proposal, getAccessToken: params.getAccessToken,
        invalidateToken: params.invalidateToken, buildBackupBundle: params.buildBackupBundle,
      });
    } else if (params.proposal.targetRuntime === 'mcp-action') {
      executionOutput = await executeMcpProposal(params.proposal);
    } else if (params.proposal.targetRuntime === 'telegram-action') {
      executionOutput = await executeTelegramProposal(params.proposal);
    } else {
      const executed = await executeHybridTool({
        name: params.proposal.name,
        code: params.editedCode,
        args: params.proposal.sampleArgs,
        targetRuntime: params.proposal.targetRuntime,
        virtualPath: params.proposal.virtualPath,
      });

      if (executed.virtualFiles.length > 0) {
        params.onVirtualFilesUpdated(executed.virtualFiles);
      }

      if (params.proposal.targetRuntime === 'js-sandbox') {
        params.onSaveTool({
          id: params.proposal.id,
          name: params.proposal.name,
          description: params.proposal.description,
          parametersSchema: params.proposal.parametersSchema,
          code: params.editedCode,
          enabled: true,
          createdAt: new Date().toISOString(),
        });
      }

      const runtimeLabel =
        executed.usedRuntime === 'webcontainer'
          ? '[WebContainer Node.js]\n'
          : '[Worker Sandbox]\n';
      executionOutput = `${runtimeLabel}${executed.outputText}`;
    }

    params.updateSession((session) => ({
      ...session,
      messages: session.messages.map((message) =>
        message.id !== params.messageId
          ? message
          : {
              ...message,
              pendingToolProposals: (message.pendingToolProposals ?? []).map((item) =>
                item.id === params.proposal.id
                  ? { ...item, code: params.editedCode, status: 'approved', executionOutput }
                  : item
              ),
            }
      ),
    }));

    recordTurnHistory({
      taskRun: {
        id: `tool-${params.proposal.id}`,
        messageId: params.messageId,
        promptSummary: `${params.proposal.name}: ${params.proposal.description}`.slice(0, 240),
        outcome: 'succeeded',
        verificationVerdict: 'skipped',
        provider: params.proposal.targetRuntime,
        toolNames: [params.proposal.name],
        durationMs: Date.now() - startedAt,
      },
    }).catch(() => {});
    if (params.proposal.targetRuntime !== 'telegram-action') {
      const alert = buildProposalAlertSummary({ proposal: params.proposal, executionOutput });
      params.onNotifyResult?.('Complete', alert.title, alert.detail, alert.bullets);
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Tool execution failed.';
    const failAlert = buildProposalAlertSummary({ proposal: params.proposal, errorMessage: errMsg });
    params.onNotifyResult?.('Failed', failAlert.title, failAlert.detail, failAlert.bullets);
    recordTurnHistory({
      taskRun: {
        id: `tool-${params.proposal.id}`,
        messageId: params.messageId,
        promptSummary: `${params.proposal.name}: ${params.proposal.description}`.slice(0, 240),
        outcome: 'failed',
        verificationVerdict: 'error',
        provider: params.proposal.targetRuntime,
        toolNames: [params.proposal.name],
        errorDetail: errMsg,
        lesson: `Tool "${params.proposal.name}" failed with: ${errMsg}`,
        durationMs: Date.now() - startedAt,
      },
    }).catch(() => {});
    throw err;
  }
}

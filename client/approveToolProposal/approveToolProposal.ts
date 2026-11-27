import type {
  AgentSession,
  CustomTool,
  PendingToolProposal,
  VirtualFileEntry,
} from '../agentTypes/agentTypes.ts';
import { executeHybridTool } from '../executeHybridTool/executeHybridTool.ts';

export async function approveToolProposal(params: {
  messageId: string;
  proposal: PendingToolProposal;
  editedCode: string;
  onSaveTool: (tool: CustomTool) => void;
  onVirtualFilesUpdated: (files: VirtualFileEntry[]) => void;
  updateSession: (updater: (session: AgentSession) => AgentSession) => void;
}): Promise<void> {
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

  params.updateSession((session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.id !== params.messageId
        ? message
        : {
            ...message,
            pendingToolProposals: (message.pendingToolProposals ?? []).map((item) =>
              item.id === params.proposal.id
                ? {
                    ...item,
                    code: params.editedCode,
                    status: 'approved',
                    executionOutput: `${runtimeLabel}${executed.outputText}`,
                  }
                : item
            ),
          }
    ),
  }));
}

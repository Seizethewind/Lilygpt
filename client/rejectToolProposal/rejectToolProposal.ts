import type { AgentSession } from '../agentTypes/agentTypes.ts';

export function rejectToolProposal(
  session: AgentSession,
  messageId: string,
  proposalId: string,
): AgentSession {
  return {
    ...session,
    messages: session.messages.map((message) =>
      message.id !== messageId
        ? message
        : {
            ...message,
            pendingToolProposals: (message.pendingToolProposals ?? []).map((proposal) =>
              proposal.id === proposalId ? { ...proposal, status: 'rejected' } : proposal,
            ),
          },
    ),
  };
}

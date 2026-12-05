import type { ChatMessage, PendingToolProposal } from '../agentTypes/agentTypes.ts';

export interface TaskAlertContent {
  title: string;
  detail: string;
  bullets: string[];
}

function stripMarkdownSnippet(text: string, maxLen = 260): string {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/[#>*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

export function buildChatTurnAlertSummary(params: {
  promptText: string;
  assistantMessage?: ChatMessage;
}): TaskAlertContent {
  const cleanPrompt = params.promptText.replace(/\s+/g, ' ').trim();
  const shortPrompt = cleanPrompt.length > 88 ? `${cleanPrompt.slice(0, 87)}…` : cleanPrompt;
  const msg = params.assistantMessage;
  const toolResults = (msg?.traceSteps ?? []).filter(
    (step) => step.type === 'tool_result' && step.status === 'completed'
  );
  const proposals = msg?.pendingToolProposals ?? [];
  const report = msg?.verificationReport;
  const replyPreview = msg?.content ? stripMarkdownSnippet(msg.content) : '';

  let title = cleanPrompt.slice(0, 72) || 'Chat Task';
  let detail = `Lilygpt finished answering your request ("${shortPrompt}").`;

  if (proposals.length > 0) {
    title = `Action Ready: ${proposals[0].description}`.slice(0, 76);
    detail = `Lilygpt scanned your workspace for "${shortPrompt}" and prepared an approval card: ${proposals[0].description}.`;
  } else if (toolResults.length > 0) {
    detail = `Lilygpt completed your request ("${shortPrompt}") using ${toolResults.length} tool step${toolResults.length === 1 ? '' : 's'}.`;
  }

  const bullets: string[] = [`Request: ${cleanPrompt.slice(0, 140) || 'Chat prompt'}`];

  for (const step of toolResults.slice(0, 3)) {
    const toolLabel = step.label.replace(/^(Tool|Result)\s*·\s*/i, '');
    bullets.push(`Tool (${toolLabel}): ${step.detail.slice(0, 120)}`);
  }

  if (proposals.length > 0) {
    bullets.push(`Waiting for approval: ${proposals.map((p) => p.description).join('; ')}`);
  }

  if (report) {
    const attempts = report.attemptsUsed && report.maxAttempts ? ` (${report.attemptsUsed}/${report.maxAttempts})` : '';
    bullets.push(`Fact-check status: ${report.verdict}${attempts}`);
  }

  if (replyPreview) {
    bullets.push(`Reply preview: ${replyPreview}`);
  }

  return { title, detail, bullets };
}

export function buildProposalAlertSummary(params: {
  proposal: PendingToolProposal;
  executionOutput?: string;
  errorMessage?: string;
}): TaskAlertContent {
  const { proposal, executionOutput, errorMessage } = params;
  const args = proposal.sampleArgs ?? {};
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  const previews = Array.isArray(args.previews)
    ? (args.previews as Array<Record<string, unknown>>)
    : [];

  if (errorMessage) {
    const bullets = [`Action: ${proposal.description}`];
    if (query) bullets.push(`Filter query: ${query}`);
    bullets.push(`Error: ${errorMessage}`);
    return {
      title: proposal.description.slice(0, 72),
      detail: `Lilygpt tried to run your approved action ("${proposal.description}"), but encountered an error.`,
      bullets,
    };
  }

  const outputLines = (executionOutput ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^\[.*\]$/.test(line));
  const outcomeSummary = outputLines.join(' · ') || 'Completed successfully.';

  let detail = `Lilygpt finished running your approved action (${proposal.description}).`;
  if (proposal.name === 'gmail_trash') {
    detail = 'Lilygpt completed your approved Gmail cleanup and moved the matched messages to Trash.';
  } else if (proposal.name === 'gmail_delete_trash') {
    detail = 'Lilygpt completed your approved Trash purge and permanently deleted the selected messages.';
  } else if (proposal.name === 'gmail_send' || proposal.name === 'gmail_reply') {
    detail = 'Lilygpt sent your approved Gmail message.';
  } else if (proposal.name === 'gmail_draft') {
    detail = 'Lilygpt saved your approved Gmail draft.';
  } else if (proposal.name === 'gmail_archive') {
    detail = 'Lilygpt archived your selected Gmail messages.';
  } else if (proposal.name.startsWith('calendar_')) {
    detail = 'Lilygpt updated your Google Calendar as approved.';
  } else if (proposal.name.startsWith('tasks_')) {
    detail = 'Lilygpt updated your Google Tasks list as approved.';
  } else if (proposal.name.startsWith('drive_')) {
    detail = 'Lilygpt completed your approved Google Drive workspace action.';
  } else if (proposal.targetRuntime === 'mcp-action') {
    detail = `Lilygpt ran your approved external MCP tool (${String(args.toolName ?? proposal.name)}).`;
  }

  const bullets: string[] = [`Action: ${proposal.description}`, `Outcome: ${outcomeSummary}`];
  if (query) bullets.push(`Filter query: ${query}`);
  if (typeof args.to === 'string' && args.to.trim()) bullets.push(`Recipient: ${args.to.trim()}`);
  if (typeof args.subject === 'string' && args.subject.trim()) bullets.push(`Email subject: ${args.subject.trim()}`);

  if (previews.length > 0) {
    const samples = previews
      .slice(0, 3)
      .map((p) => `"${String(p.subject ?? '(No subject)').slice(0, 48)}" — ${String(p.sender ?? p.from ?? 'Unknown').slice(0, 32)}`)
      .join(' | ');
    bullets.push(`Sample messages: ${samples}`);
  }

  return {
    title: (outputLines[0] || proposal.description).slice(0, 76),
    detail,
    bullets,
  };
}

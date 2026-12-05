import type { AgentSession, ChatMessage, PendingToolProposal, TraceStep } from '../agentTypes/agentTypes.ts';
import { buildWorkspaceToolProposal } from '../executeWorkspaceAgentTool/executeWorkspaceAgentTool.ts';
import { listCalendarEvents, listGoogleTasks } from '../googleCalendarTasksService/googleCalendarTasksService.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';
import { runMcpSlashCommand } from '../executeMcpSlashCommand/executeMcpSlashCommand.ts';
import { runTelegramSlashCommand } from '../telegram/telegramSlashCommand.ts';
import type { WeatherLocationPref } from '../notificationTypes/notificationTypes.ts';
import { SLASH_COMMAND_CATALOG, parseSlashCommand } from '../parseSlashCommand/parseSlashCommand.ts';
import { fetchDailyWeatherForecast } from '../telegram/telegramService.ts';

function buildHelpMarkdown(): string {
  const lines = SLASH_COMMAND_CATALOG.map((item) => `- \`${item.template}\` — ${item.summary}`);
  return [
    '### Slash Commands',
    'Messages starting with `/` run deterministically with zero AI guessing:',
    '',
    ...lines,
    '',
    '**Gmail filter flags:** `Age:oldest` (30d+ oldest-first), `age:30d`, `before:YYYY-MM-DD`, `after:YYYY-MM-DD`, `category:promotions|spam|social|unread`, `from:sender@example.com`, `q:"text"`, `mail_count:1-1000|maximum`',
  ].join('\n');
}

function appendTurn(params: {
  updateSession: (updater: (s: AgentSession) => AgentSession) => void;
  userText: string;
  assistantText: string;
  traceSteps?: TraceStep[];
  proposals?: PendingToolProposal[];
}): ChatMessage {
  const now = new Date().toISOString();
  const userMsg: ChatMessage = {
    id: `msg-user-${Date.now()}`, role: 'user', content: params.userText, createdAt: now, traceSteps: [], sources: [],
  };
  const assistantMsg: ChatMessage = {
    id: `msg-ai-${Date.now() + 1}`, role: 'assistant', content: params.assistantText,
    routingReason: 'Slash Command', createdAt: now, traceSteps: params.traceSteps ?? [],
    sources: [], pendingToolProposals: params.proposals ?? [],
  };
  params.updateSession((s) => ({
    ...s,
    title: s.messages.length === 0 ? params.userText.slice(0, 42) : s.title,
    updatedAt: now,
    messages: [...s.messages, userMsg, assistantMsg],
  }));
  return assistantMsg;
}

export async function executeSlashCommand(params: {
  rawText: string;
  weatherLocation?: WeatherLocationPref;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  updateSession: (updater: (session: AgentSession) => AgentSession) => void;
}): Promise<{ assistantMessage: ChatMessage }> {
  const parsed = parseSlashCommand(params.rawText);
  if (!parsed.ok) {
    const msg = appendTurn({
      updateSession: params.updateSession,
      userText: params.rawText,
      assistantText: `**Command Error:** ${parsed.error}\n\nType \`/help\` for examples.`,
      traceSteps: [{ id: `cmd-${Date.now()}`, type: 'error', label: 'Slash Command Syntax', detail: parsed.error, status: 'error' }],
    });
    return { assistantMessage: msg };
  }

  const cmd = parsed.command;
  if (cmd.kind === 'help') {
    const msg = appendTurn({ updateSession: params.updateSession, userText: params.rawText, assistantText: buildHelpMarkdown() });
    return { assistantMessage: msg };
  }

  if (cmd.kind === 'weather') {
    const target: WeatherLocationPref = cmd.city
      ? { city: cmd.city }
      : (params.weatherLocation ?? { city: '' });
    const weather = await fetchDailyWeatherForecast(target);
    const content = [`**${weather.summary}**`, '', ...weather.bullets.map((b) => `- ${b}`)].join('\n');
    const msg = appendTurn({
      updateSession: params.updateSession, userText: params.rawText, assistantText: content,
      traceSteps: [{ id: `cmd-${Date.now()}`, type: 'tool_result', label: 'Weather Lookup (°C)', detail: weather.locationLabel, status: 'completed' }],
    });
    return { assistantMessage: msg };
  }

  if (cmd.kind === 'mcp-tools' || cmd.kind === 'mcp-call') {
    const res = await runMcpSlashCommand(cmd);
    return { assistantMessage: appendTurn({ updateSession: params.updateSession, userText: params.rawText, assistantText: res.assistantText, traceSteps: res.traceSteps, proposals: res.proposals }) };
  }
  if (cmd.kind === 'telegram-status' || cmd.kind === 'telegram-send') {
    const res = await runTelegramSlashCommand(cmd);
    return { assistantMessage: appendTurn({ updateSession: params.updateSession, userText: params.rawText, assistantText: res.assistantText, traceSteps: res.traceSteps, proposals: res.proposals }) };
  }

  const token = params.getAccessToken();
  if (!token) throw new Error('Google Workspace sign-in token expired. Sign in again under Settings > Account.');

  try {
    if (cmd.kind === 'agenda') {
      const now = new Date();
      const end = new Date(now.getTime() + cmd.days * 86400000);
      const events = await listCalendarEvents({ token, timeMin: now.toISOString(), timeMax: end.toISOString(), query: cmd.query, maxResults: 30 });
      const body = events.length === 0
        ? `No Calendar events found in the next ${cmd.days} day(s).`
        : [`### Agenda (Next ${cmd.days} Days)`, '', ...events.map((ev) => `- **${ev.summary}** · ${ev.start}${ev.location ? ` · ${ev.location}` : ''}`)].join('\n');
      const msg = appendTurn({
        updateSession: params.updateSession, userText: params.rawText, assistantText: body,
        traceSteps: [{ id: `cmd-${Date.now()}`, type: 'tool_result', label: 'Calendar Agenda', detail: `Loaded ${events.length} event(s)`, status: 'completed' }],
      });
      return { assistantMessage: msg };
    }

    if (cmd.kind === 'tasks') {
      const tasks = await listGoogleTasks({ token, showCompleted: cmd.showCompleted, maxResults: cmd.count });
      const body = tasks.length === 0
        ? 'No matching Google Tasks found.'
        : [`### Google Tasks`, '', ...tasks.map((t) => `- [${t.status === 'completed' ? 'x' : ' '}] **${t.title}**${t.due ? ` (Due ${t.due.slice(0, 10)})` : ''}`)].join('\n');
      const msg = appendTurn({
        updateSession: params.updateSession, userText: params.rawText, assistantText: body,
        traceSteps: [{ id: `cmd-${Date.now()}`, type: 'tool_result', label: 'Google Tasks', detail: `Loaded ${tasks.length} task(s)`, status: 'completed' }],
      });
      return { assistantMessage: msg };
    }

    if (cmd.kind === 'mail-send' || cmd.kind === 'mail-draft' || cmd.kind === 'mail-reply') {
      const toolName = cmd.kind === 'mail-send' ? 'gmail_send' : cmd.kind === 'mail-draft' ? 'gmail_draft' : 'gmail_reply';
      const proposal = buildWorkspaceToolProposal(toolName, {
        to: cmd.to, subject: cmd.subject, body: cmd.body,
        ...(cmd.threadId ? { threadId: cmd.threadId } : {}),
      });
      const msg = appendTurn({
        updateSession: params.updateSession, userText: params.rawText,
        assistantText: `Prepared **${toolName.replace('gmail_', 'Gmail ')}** for \`${cmd.to}\`. Review the card below and click **Approve & Run**.`,
        traceSteps: [{ id: `cmd-${Date.now()}`, type: 'tool_call', label: 'Slash Command Proposal', detail: `${toolName} -> ${cmd.to}`, status: 'completed' }],
        proposals: [proposal],
      });
      return { assistantMessage: msg };
    }

    if (cmd.kind !== 'mail-scan' && cmd.kind !== 'mail-trash' && cmd.kind !== 'mail-purge-trash') {
      throw new Error('Unsupported slash command.');
    }

    const scan = await runGoogleGmailAction({
      mode: 'scan', token, categories: cmd.categories, customFilter: cmd.customFilter,
      maxIds: cmd.count, sort: cmd.sort,
    });
    const ids = scan.matchedIds ?? [];
    const previews = scan.previews ?? [];
    const note = scan.truncated ? ' (scanned newest 10,000 messages; add `before:YYYY-MM-DD` or `from:` to narrow further)' : '';

    if (cmd.kind === 'mail-scan') {
      const previewLines = previews.slice(0, 20).map((p) => `- **${p.subject}** — ${p.sender}${p.date ? ` (${p.date})` : ''}`);
      const content = ids.length === 0
        ? `No Gmail messages matched \`${cmd.displayQuery}\`.`
        : [`Found **${ids.length}** message(s) (${cmd.sort}-first)${note}.`, '', ...previewLines].join('\n');
      const msg = appendTurn({
        updateSession: params.updateSession, userText: params.rawText, assistantText: content,
        traceSteps: [{ id: `cmd-${Date.now()}`, type: 'tool_result', label: `Gmail Scan (${cmd.sort})`, detail: `${ids.length} match(es) for ${cmd.displayQuery}`, status: 'completed' }],
      });
      return { assistantMessage: msg };
    }

    if (ids.length === 0) {
      const msg = appendTurn({
        updateSession: params.updateSession, userText: params.rawText,
        assistantText: `No Gmail messages matched \`${cmd.displayQuery}\`. No action created.`,
        traceSteps: [{ id: `cmd-${Date.now()}`, type: 'tool_result', label: 'Gmail Match Check', detail: '0 matches', status: 'completed' }],
      });
      return { assistantMessage: msg };
    }

    const isPurge = cmd.kind === 'mail-purge-trash';
    const proposal = buildWorkspaceToolProposal(isPurge ? 'gmail_delete_trash' : 'gmail_trash', {
      messageIds: ids, matchedCount: ids.length, previews, query: cmd.displayQuery,
      reason: `Slash command (${cmd.sort}-first)${note}`,
    });
    const actionText = isPurge ? 'permanently delete' : 'move to Trash';
    const msg = appendTurn({
      updateSession: params.updateSession, userText: params.rawText,
      assistantText: `Matched **${ids.length}** message(s) (${cmd.sort}-first)${note}. Review the previews below and click **Approve & Run** to ${actionText}.`,
      traceSteps: [{ id: `cmd-${Date.now()}`, type: 'tool_call', label: `Gmail ${isPurge ? 'Purge' : 'Trash'} Proposal`, detail: `${ids.length} message(s) staged`, status: 'completed' }],
      proposals: [proposal],
    });
    return { assistantMessage: msg };
  } catch (err) {
    if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
      params.invalidateToken();
      throw new Error('Google access token expired. Sign in again under Settings > Account.');
    }
    throw err;
  }
}

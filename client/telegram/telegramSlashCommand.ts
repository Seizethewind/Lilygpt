import type { PendingToolProposal, TraceStep } from '../agentTypes/agentTypes.ts';
import { buildWorkspaceToolProposal } from '../executeWorkspaceAgentTool/executeWorkspaceAgentTool.ts';
import { fetchTelegramStatus, sendTelegramNotification } from './telegramService.ts';

export type ParsedTelegramCommand =
  | { kind: 'telegram-status' }
  | {
      kind: 'telegram-send';
      kindType: 'Notice' | 'Complete' | 'Failed';
      title: string;
      detail: string;
      bullets: string[];
    };

function splitField(token: string): { key: string; value: string } | null {
  const idx = token.indexOf(':');
  if (idx <= 0) return null;
  return { key: token.slice(0, idx).toLowerCase(), value: token.slice(idx + 1).trim() };
}

export function parseTelegramSlashTokens(
  rest: string[]
): { ok: true; command: ParsedTelegramCommand } | { ok: false; error: string } {
  const sub = (rest[0] ?? 'status').toLowerCase();
  if (sub === 'status' || sub === 'check') {
    return { ok: true, command: { kind: 'telegram-status' } };
  }

  if (sub === 'send') {
    const args = rest.slice(1);
    if (args.length === 0) {
      return {
        ok: false,
        error: 'Provide a message: `/telegram send "Your message"` or `/telegram send title:"Update" body:"..."`.',
      };
    }

    let kindType: 'Notice' | 'Complete' | 'Failed' = 'Notice';
    let title = 'Message from Lilygpt';
    let detail = '';
    const loose: string[] = [];

    for (const tok of args) {
      const kv = splitField(tok);
      if (!kv) {
        loose.push(tok);
        continue;
      }
      if (kv.key === 'title' && kv.value) title = kv.value;
      else if ((kv.key === 'body' || kv.key === 'msg' || kv.key === 'message' || kv.key === 'detail') && kv.value) {
        detail = kv.value;
      } else if (kv.key === 'kind') {
        const low = kv.value.toLowerCase();
        kindType = low === 'complete' ? 'Complete' : low === 'failed' ? 'Failed' : 'Notice';
      } else {
        loose.push(tok);
      }
    }

    const finalDetail = (detail || loose.join(' ')).trim();
    if (!finalDetail) {
      return { ok: false, error: 'Message text cannot be empty for `/telegram send`.' };
    }
    return { ok: true, command: { kind: 'telegram-send', kindType, title, detail: finalDetail, bullets: [] } };
  }

  return {
    ok: false,
    error: 'Unknown /telegram action. Use `/telegram status` or `/telegram send title:"..." body:"..."`.',
  };
}

export async function runTelegramSlashCommand(cmd: ParsedTelegramCommand): Promise<{
  assistantText: string;
  traceSteps: TraceStep[];
  proposals?: PendingToolProposal[];
}> {
  const status = await fetchTelegramStatus();

  if (cmd.kind === 'telegram-status') {
    const botLabel = status.botUsername ? `@${status.botUsername.replace(/^@/, '')}` : 'Not set';
    const lines = [
      '### Telegram Connection',
      '',
      `- **Status:** ${status.paired ? 'Connected & Paired' : status.botConfigured ? 'Bot token saved (awaiting `/start` pairing)' : 'Not configured'}`,
      `- **Bot:** \`${botLabel}\` (${status.botSource})`,
      `- **Paired Chat:** ${status.paired ? status.pairedLabel || 'Connected' : 'None'}`,
      `- **Two-Way Bot:** ${status.webhookEnabled ? `Active (${status.webhookUrl || '/api/telegram/webhook'})` : 'Off (enable in Settings > Notifications)'}`,
      ...(status.hasPendingPair ? ['- **Pending Pair Link:** Active (open Telegram `/start` link and verify under Settings > Notifications)'] : []),
      ...(!status.paired ? ['', 'Configure or pair your bot in **Settings > Notifications**.'] : []),
    ];
    return {
      assistantText: lines.join('\n'),
      traceSteps: [
        {
          id: `cmd-tg-${Date.now()}`,
          type: 'tool_result',
          label: 'Telegram Status',
          detail: status.paired ? `Paired with ${status.pairedLabel || 'Telegram'}` : 'Not paired',
          status: 'completed',
        },
      ],
    };
  }

  if (!status.paired) {
    throw new Error('Telegram is not paired yet. Connect and pair your bot in Settings > Notifications first.');
  }

  const proposal = buildWorkspaceToolProposal('telegram_send', {
    kind: cmd.kindType,
    title: cmd.title,
    detail: cmd.detail,
    bullets: cmd.bullets,
    botUsername: status.botUsername,
    pairedLabel: status.pairedLabel,
  });

  return {
    assistantText: `Prepared a Telegram **${cmd.kindType}** alert for **${status.pairedLabel || 'your paired Telegram chat'}**. Review the card below and click **Approve & Run**.`,
    traceSteps: [
      {
        id: `cmd-tg-${Date.now()}`,
        type: 'tool_call',
        label: 'Telegram Proposal',
        detail: `${cmd.kindType}: ${cmd.title}`,
        status: 'completed',
      },
    ],
    proposals: [proposal],
  };
}

export async function executeTelegramProposal(proposal: PendingToolProposal): Promise<string> {
  const args = proposal.sampleArgs ?? {};
  const rawKind = String(args.kind ?? 'Notice');
  const kind = rawKind === 'Complete' || rawKind === 'Failed' ? rawKind : 'Notice';
  const title = String(args.title ?? 'Lilygpt Update').trim() || 'Lilygpt Update';
  const detail = String(args.detail ?? args.message ?? '').trim();
  if (!detail) {
    throw new Error('Telegram message body cannot be empty.');
  }
  const bullets = Array.isArray(args.bullets) ? args.bullets.map(String).filter(Boolean).slice(0, 8) : [];
  await sendTelegramNotification({ kind, title, detail, bullets });
  return `[Telegram Sent]\nKind: ${kind}\nTitle: ${title}\nMessage: ${detail}`;
}

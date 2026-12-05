import type { GoogleAccountState } from '../agentTypes/agentTypes.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';

export async function sendTaskAlertEmail(params: {
  account: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  kind: 'Complete' | 'Failed' | 'Notice';
  title: string;
  detail: string;
  bullets?: string[];
}): Promise<{ sent: boolean }> {
  const token = params.getAccessToken();
  if (!params.account.alertsEnabled || !params.account.userEmail || !token) {
    return { sent: false };
  }

  const intro =
    params.kind === 'Failed'
      ? "Hi! Lilygpt ran into an issue while handling your task. Here's what happened:"
      : params.kind === 'Notice'
        ? "Hi! Here's a quick heads-up from Lilygpt:"
        : "Hi! Here's a quick update on what Lilygpt just finished for you:";

  const bulletLines = (params.bullets ?? [])
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => `• ${item}`);

  const bodySections = [
    intro,
    '',
    params.detail.trim(),
    ...(bulletLines.length > 0 ? ['', 'Key Details:', ...bulletLines] : []),
    '',
    `Status: ${params.kind}`,
    `Task: ${params.title}`,
    `Time: ${new Date().toLocaleString()}`,
  ];

  try {
    await runGoogleGmailAction({
      mode: 'send',
      token,
      to: params.account.userEmail,
      subject: `[Lilygpt] ${params.kind}: ${params.title.slice(0, 80)}`,
      body: bodySections.join('\n'),
    });
    return { sent: true };
  } catch (err) {
    if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
      params.invalidateToken();
    }
    return { sent: false };
  }
}

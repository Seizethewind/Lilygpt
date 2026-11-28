import type { GoogleAccountState } from '../agentTypes/agentTypes.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';

export async function sendTaskAlertEmail(params: {
  account: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  kind: 'Complete' | 'Failed' | 'Notice';
  title: string;
  detail: string;
}): Promise<{ sent: boolean }> {
  const token = params.getAccessToken();
  if (!params.account.alertsEnabled || !params.account.userEmail || !token) {
    return { sent: false };
  }

  try {
    await runGoogleGmailAction({
      mode: 'send',
      token,
      to: params.account.userEmail,
      subject: `[Lilygpt] ${params.kind}: ${params.title.slice(0, 80)}`,
      body: [
        `Status: ${params.kind}`,
        `Task: ${params.title}`,
        `Time: ${new Date().toLocaleString()}`,
        '',
        params.detail,
      ].join('\n'),
    });
    return { sent: true };
  } catch (err) {
    if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
      params.invalidateToken();
    }
    return { sent: false };
  }
}

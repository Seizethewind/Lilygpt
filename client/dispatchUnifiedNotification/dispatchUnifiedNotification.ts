import type { GoogleAccountState } from '../agentTypes/agentTypes.ts';
import type {
  NotificationCategory,
  NotificationChannelOverride,
  NotificationKind,
  TelegramNotificationPrefs,
} from '../notificationTypes/notificationTypes.ts';
import { sendTaskAlertEmail } from '../sendTaskAlertEmail/sendTaskAlertEmail.ts';
import { sendTelegramNotification } from '../telegramNotificationService/telegramNotificationService.ts';

function isTelegramCategoryEnabled(
  prefs: TelegramNotificationPrefs,
  category: NotificationCategory
): boolean {
  if (!prefs.enabled) return false;
  if (category === 'chat') return prefs.categories.chatSummaries;
  if (category === 'task') return prefs.categories.taskAndApprovalAlerts;
  return prefs.categories.routineDigests;
}

export async function dispatchUnifiedNotification(params: {
  account: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  telegramPrefs: TelegramNotificationPrefs;
  category: NotificationCategory;
  kind: NotificationKind;
  title: string;
  detail: string;
  bullets?: string[];
  channelOverride?: NotificationChannelOverride;
}): Promise<{ gmailSent: boolean; telegramSent: boolean }> {
  const shouldSendGmail =
    params.channelOverride?.gmail !== undefined
      ? params.channelOverride.gmail
      : params.account.alertsEnabled;

  const shouldSendTelegram =
    params.channelOverride?.telegram !== undefined
      ? params.channelOverride.telegram && params.telegramPrefs.enabled
      : isTelegramCategoryEnabled(params.telegramPrefs, params.category);

  const tasks: Array<Promise<{ channel: 'gmail' | 'telegram'; sent: boolean }>> = [];

  if (shouldSendGmail) {
    tasks.push(
      sendTaskAlertEmail({
        account: params.account,
        getAccessToken: params.getAccessToken,
        invalidateToken: params.invalidateToken,
        kind: params.kind,
        title: params.title,
        detail: params.detail,
        bullets: params.bullets,
      })
        .then((res) => ({ channel: 'gmail' as const, sent: res.sent }))
        .catch(() => ({ channel: 'gmail' as const, sent: false }))
    );
  }

  if (shouldSendTelegram) {
    tasks.push(
      sendTelegramNotification({
        kind: params.kind,
        title: params.title,
        detail: params.detail,
        bullets: params.bullets,
      })
        .then((res) => ({ channel: 'telegram' as const, sent: Boolean(res.sent) }))
        .catch(() => ({ channel: 'telegram' as const, sent: false }))
    );
  }

  const results = await Promise.all(tasks);
  return {
    gmailSent: results.some((r) => r.channel === 'gmail' && r.sent),
    telegramSent: results.some((r) => r.channel === 'telegram' && r.sent),
  };
}

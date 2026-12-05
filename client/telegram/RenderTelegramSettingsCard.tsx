import type { WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';
import type {
  TelegramCategoryPrefs,
  TelegramNotificationPrefs,
  WeatherLocationPref,
} from '../notificationTypes/notificationTypes.ts';
import { useTelegramSettings } from './useTelegramSettings.ts';

const CATEGORY_LABELS: Array<[keyof TelegramCategoryPrefs, string]> = [
  ['routineDigests', 'Daily digests (unread Gmail, Calendar, Tasks, Weather)'],
  ['taskAndApprovalAlerts', 'Task failures and Approve-and-Run alerts'],
  ['chatSummaries', 'Every completed chat message summary'],
];

export function RenderTelegramSettingsCard(props: {
  telegramPrefs: TelegramNotificationPrefs;
  weatherLocation: WeatherLocationPref;
  onUpdateTelegramPrefs: (next: TelegramNotificationPrefs) => void;
  onUpdateWeatherLocation: (next: WeatherLocationPref) => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
}) {
  const tg = useTelegramSettings(props);
  const status = tg.status;
  const hasGps =
    typeof props.weatherLocation.latitude === 'number' &&
    typeof props.weatherLocation.longitude === 'number';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-[#252A41] pb-3">
        <div className="min-w-0">
          <span className="block text-sm font-semibold text-slate-900 dark:text-white">Telegram Control & Notifications</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
            {status?.paired
              ? `@${status.botUsername} · Paired as ${status.pairedLabel}`
              : status?.botConfigured
                ? `@${status.botUsername || 'Bot'} · Ready to pair`
                : 'Pair a BotFather bot via /start'}
          </span>
        </div>
        <button
          type="button" role="switch" aria-checked={props.telegramPrefs.enabled}
          onClick={() => props.onUpdateTelegramPrefs({ ...props.telegramPrefs, enabled: !props.telegramPrefs.enabled })}
          className={`min-h-[36px] min-w-[64px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            props.telegramPrefs.enabled
              ? 'border-indigo-500 bg-indigo-600 text-white'
              : 'border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] text-slate-600 dark:text-slate-300'
          }`}
        >
          {props.telegramPrefs.enabled ? 'On' : 'Off'}
        </button>
      </div>

      <form onSubmit={tg.handleConnectBot} className="flex flex-col sm:flex-row gap-2">
        <input
          type="password" value={tg.botTokenInput} onChange={(e) => tg.setBotTokenInput(e.target.value)}
          placeholder={status?.botConfigured ? `Bot token (${status.maskedToken}) — paste to replace` : 'Paste Telegram BotFather token'}
          className="flex-1 rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 font-mono"
        />
        <button
          type="submit" disabled={tg.busyAction === 'connect'}
          className="min-h-[38px] rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {tg.busyAction === 'connect' ? 'Connecting…' : status?.paired ? 'Re-pair' : 'Connect Bot'}
        </button>
      </form>

      {status?.hasPendingPair && status.deepLink && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] p-3 text-xs">
          <span className="text-slate-600 dark:text-slate-300">Open Telegram and tap Start to link your account.</span>
          <div className="flex items-center gap-2 shrink-0">
            <a href={status.deepLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[36px] items-center rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-500 whitespace-nowrap shrink-0">
              Open in Telegram
            </a>
            <button type="button" disabled={tg.busyAction === 'pair'} onClick={() => { void tg.checkPairing(false); }} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#11131F] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
              {tg.busyAction === 'pair' ? 'Checking…' : 'Verify Pairing'}
            </button>
          </div>
        </div>
      )}

      {status?.paired && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-emerald-700 dark:text-emerald-300">Connected · {status.pairedLabel}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button type="button" disabled={tg.busyAction === 'test'} onClick={tg.handleSendTest} className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0">
                {tg.busyAction === 'test' ? 'Sending…' : 'Send Test'}
              </button>
              <button type="button" onClick={tg.handleDisconnect} className="min-h-[36px] px-2 text-xs text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0">
                Disconnect
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] p-3 text-xs">
            <div className="min-w-0 space-y-0.5">
              <span className="block font-semibold text-slate-800 dark:text-slate-100">Two-Way Bot Control</span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {status.webhookEnabled ? `Live · ${status.webhookUrl || '/api/telegram/webhook'}` : 'Chat, search, weather, memory & MCP directly in Telegram'}
              </span>
            </div>
            <button
              type="button" disabled={tg.busyAction === 'webhook'} onClick={() => { void tg.handleToggleWebhook(); }}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                status.webhookEnabled
                  ? 'border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-indigo-600 text-white hover:bg-indigo-500'
              }`}
            >
              {tg.busyAction === 'webhook' ? 'Saving…' : status.webhookEnabled ? 'Webhook Active' : 'Enable Two-Way Bot'}
            </button>
          </div>
        </div>
      )}

      <div className="divide-y divide-slate-100 dark:divide-[#252A41] text-xs">
        {CATEGORY_LABELS.map(([key, label]) => (
          <div key={key} className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-slate-700 dark:text-slate-200">{label}</span>
            <button
              type="button" role="switch" aria-checked={props.telegramPrefs.categories[key]}
              onClick={() => tg.toggleCategory(key)}
              className={`min-h-[32px] min-w-[54px] rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                props.telegramPrefs.categories[key]
                  ? 'border-indigo-500/50 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-[#252A41] text-slate-500 dark:text-slate-400'
              }`}
            >
              {props.telegramPrefs.categories[key] ? 'On' : 'Off'}
            </button>
          </div>
        ))}
      </div>

      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#252A41]">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text" value={tg.cityInput} onChange={(e) => tg.setCityInput(e.target.value)}
            onBlur={() => tg.saveCityInput(false)}
            placeholder="Weather city (e.g. Tokyo, London, Manila)"
            className="flex-1 rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <button type="button" onClick={() => tg.saveCityInput(true)} className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">Save City</button>
          <button type="button" disabled={tg.busyAction === 'geo'} onClick={tg.handleDetectLocation} className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
            {tg.busyAction === 'geo' ? 'Locating…' : 'Detect GPS'}
          </button>
        </div>
        {hasGps && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">GPS active · {props.weatherLocation.latitude?.toFixed(4)}, {props.weatherLocation.longitude?.toFixed(4)}</span>
            <button type="button" onClick={tg.clearGpsLocation} className="text-slate-600 dark:text-slate-300 hover:underline whitespace-nowrap shrink-0">Clear GPS</button>
          </div>
        )}
      </div>

      {tg.feedback && (
        <p className={`text-xs ${tg.feedback.kind === 'err' ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-300'}`}>
          {tg.feedback.text}
        </p>
      )}
    </div>
  );
}

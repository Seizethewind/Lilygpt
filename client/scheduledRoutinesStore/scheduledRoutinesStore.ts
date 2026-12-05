import type { ScheduledRoutine } from '../assistantSuiteTypes/assistantSuiteTypes.ts';
import { listCalendarEvents, listGoogleTasks } from '../googleCalendarTasksService/googleCalendarTasksService.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';
import type { NotificationChannelOverride, WeatherLocationPref } from '../notificationTypes/notificationTypes.ts';
import { fetchDailyWeatherForecast } from '../telegramNotificationService/telegramNotificationService.ts';

const STORAGE_KEY = 'lilygpt.routines.v1';

const DEFAULT_ROUTINES: ScheduledRoutine[] = [
  {
    id: 'routine-morning-digest',
    title: 'Daily Agenda & Inbox Digest',
    cadence: 'daily',
    kind: 'morning_digest',
    prompt: 'Summarize today’s Calendar events, open Google Tasks, and unread inbox count.',
    enabled: false,
    sendEmailDigest: false,
    sendTelegramDigest: true,
  },
  {
    id: 'routine-daily-weather',
    title: 'Daily Weather Forecast',
    cadence: 'daily',
    kind: 'weather_forecast',
    prompt: 'Fetch today’s local weather forecast and send a Telegram update.',
    enabled: false,
    sendEmailDigest: false,
    sendTelegramDigest: true,
  },
  {
    id: 'routine-weekly-cleanup',
    title: 'Weekly Inbox Cleanup Check',
    cadence: 'weekly',
    kind: 'inbox_cleanup',
    prompt: 'Scan Gmail promotions and old Trash items so I can review cleanup.',
    enabled: false,
    sendEmailDigest: false,
    sendTelegramDigest: true,
  },
];

export function loadScheduledRoutines(): ScheduledRoutine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ROUTINES;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_ROUTINES;
    const stored = parsed as ScheduledRoutine[];
    const existingIds = new Set(stored.map((r) => r.id));
    const missingDefaults = DEFAULT_ROUTINES.filter((d) => !existingIds.has(d.id));
    return [...stored, ...missingDefaults].map((r) => ({
      ...r,
      sendTelegramDigest: typeof r.sendTelegramDigest === 'boolean' ? r.sendTelegramDigest : true,
    }));
  } catch {
    return DEFAULT_ROUTINES;
  }
}

export function saveScheduledRoutines(routines: ScheduledRoutine[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(routines));
  } catch {
    // Ignore storage quota issues
  }
}

export function isRoutineDue(routine: ScheduledRoutine, nowMs = Date.now()): boolean {
  if (!routine.enabled) return false;
  if (!routine.lastRunAt) return true;
  const lastMs = Date.parse(routine.lastRunAt);
  if (!Number.isFinite(lastMs)) return true;
  const intervalMs = routine.cadence === 'weekly' ? 7 * 86400000 : 20 * 3600000;
  return nowMs - lastMs >= intervalMs;
}

function showBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, { body: body.slice(0, 200), icon: '/pwa-192x192.png' });
    } catch {
      // Ignore notification construction failure on restricted contexts
    }
  }
}

function resolveBrowserPosition(): Promise<WeatherLocationPref | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ city: 'Current Location', latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 6000 }
    );
  });
}

export async function runScheduledRoutine(params: {
  routine: ScheduledRoutine;
  weatherLocation: WeatherLocationPref;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onNotifyDigest?: (title: string, detail: string, bullets: string[], channels: NotificationChannelOverride) => void;
  onRunCustomPrompt?: (prompt: string) => Promise<void>;
}): Promise<{ summary: string; ranAt: string }> {
  const ranAt = new Date().toISOString();
  const { routine } = params;
  const channels: NotificationChannelOverride = {
    gmail: routine.sendEmailDigest,
    telegram: routine.sendTelegramDigest ?? true,
  };

  if (routine.kind === 'custom_prompt') {
    if (params.onRunCustomPrompt) await params.onRunCustomPrompt(routine.prompt);
    const summary = `Dispatched prompt: "${routine.prompt.slice(0, 90)}"`;
    showBrowserNotification(routine.title, summary);
    if (channels.gmail || channels.telegram) {
      params.onNotifyDigest?.(routine.title, summary, [`Prompt: ${routine.prompt}`], channels);
    }
    return { summary, ranAt };
  }

  if (routine.kind === 'weather_forecast') {
    let loc = params.weatherLocation;
    if (!loc.city.trim() && (loc.latitude === undefined || loc.longitude === undefined)) {
      const detected = await resolveBrowserPosition();
      if (detected) loc = detected;
    }
    const forecast = await fetchDailyWeatherForecast(loc);
    showBrowserNotification('Lilygpt Weather Update', forecast.summary);
    if (channels.gmail || channels.telegram) {
      params.onNotifyDigest?.('Daily Weather Forecast', forecast.summary, forecast.bullets, channels);
    }
    return { summary: forecast.summary, ranAt };
  }

  const token = params.getAccessToken();
  if (!token) throw new Error('Sign in with Google to run Workspace routines.');

  try {
    if (routine.kind === 'morning_digest') {
      const endOfDay = new Date(Date.now() + 36 * 3600000).toISOString();
      const [events, tasks, unreadScan] = await Promise.all([
        listCalendarEvents({ token, timeMax: endOfDay, maxResults: 8 }),
        listGoogleTasks({ token, showCompleted: false, maxResults: 15 }),
        runGoogleGmailAction({ mode: 'scan', token, categories: [], customFilter: 'in:inbox is:unread', maxIds: 30 }),
      ]);
      const unreadCount = unreadScan.matchedIds?.length ?? 0;
      const summary = `${events.length} event(s) · ${tasks.length} open task(s) · ${unreadCount} unread inbox`;
      const bullets = [
        ...events.slice(0, 3).map((e) => `Event: ${e.summary} (${e.start.slice(0, 16)})`),
        ...tasks.slice(0, 3).map((t) => `Task: ${t.title}`),
        `Unread inbox messages scanned: ${unreadCount}`,
      ];
      showBrowserNotification('Lilygpt Daily Digest', summary);
      if (channels.gmail || channels.telegram) {
        params.onNotifyDigest?.('Daily Agenda & Inbox Digest', summary, bullets, channels);
      }
      return { summary, ranAt };
    }

    const [promoScan, trashScan] = await Promise.all([
      runGoogleGmailAction({ mode: 'scan', token, categories: ['promotions'], customFilter: '', maxIds: 60 }),
      runGoogleGmailAction({ mode: 'scan', token, categories: ['oldTrash'], customFilter: '', maxIds: 60 }),
    ]);
    const promoCount = promoScan.matchedIds?.length ?? 0;
    const trashCount = trashScan.matchedIds?.length ?? 0;
    const summary = `${promoCount} promotions · ${trashCount} old Trash item(s) ready for review`;
    showBrowserNotification('Weekly Inbox Check', summary);
    if (channels.gmail || channels.telegram) {
      params.onNotifyDigest?.('Weekly Inbox Check', summary, [`Promotions found: ${promoCount}`, `Trash older than 30d: ${trashCount}`], channels);
    }
    return { summary, ranAt };
  } catch (err) {
    if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
      params.invalidateToken();
      throw new Error('Google access token expired. Sign in again in Settings > Account.');
    }
    throw err;
  }
}

import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';
import type { TelegramTaskItem } from '../historyTypes/historyTypes.ts';
import type {
  NotificationKind,
  TelegramChannelStatus,
  WeatherForecastSummary,
  WeatherLocationPref,
} from '../notificationTypes/notificationTypes.ts';

const CLIENT_REQUEST_TIMEOUT_MS = 12000;

async function authorizedJson<T>(url: string, init?: RequestInit): Promise<T> {
  const authHeaders = await buildFirebaseAuthHeaders();
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        ...(init?.headers ?? {}),
      },
      signal: init?.signal ?? AbortSignal.timeout(CLIENT_REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new Error('Request timed out. Please try again.');
    }
    throw err;
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}.`);
  }
  return data;
}

export function fetchTelegramStatus(): Promise<TelegramChannelStatus> {
  return authorizedJson<TelegramChannelStatus>('/api/notifications/telegram/status', { method: 'GET' });
}

export function connectTelegramBot(botToken?: string): Promise<TelegramChannelStatus> {
  return authorizedJson<TelegramChannelStatus>('/api/notifications/telegram/connect', {
    method: 'POST',
    body: JSON.stringify(botToken?.trim() ? { botToken: botToken.trim() } : {}),
  });
}

export function verifyTelegramPairing(): Promise<{
  paired: boolean;
  pending?: boolean;
  botUsername?: string;
  pairedLabel?: string;
}> {
  return authorizedJson('/api/notifications/telegram/pair', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function enableTelegramWebhook(origin?: string): Promise<{ webhookEnabled: boolean; webhookUrl: string }> {
  return authorizedJson('/api/notifications/telegram/webhook', {
    method: 'POST',
    body: JSON.stringify({ origin: origin ?? (typeof window !== 'undefined' ? window.location.origin : '') }),
  });
}

export function disableTelegramWebhook(): Promise<{ webhookEnabled: boolean; webhookUrl: string }> {
  return authorizedJson('/api/notifications/telegram/webhook', {
    method: 'DELETE',
  });
}

export function disconnectTelegramChannel(): Promise<{ ok: boolean; paired?: boolean; webhookEnabled?: boolean }> {
  return authorizedJson('/api/notifications/telegram/disconnect', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function sendTelegramNotification(params: {
  kind: NotificationKind;
  title: string;
  detail: string;
  bullets?: string[];
}): Promise<{ sent: boolean }> {
  return authorizedJson('/api/notifications/telegram/send', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function fetchDailyWeatherForecast(location: WeatherLocationPref): Promise<WeatherForecastSummary> {
  return authorizedJson<WeatherForecastSummary>('/api/weather/forecast', {
    method: 'POST',
    body: JSON.stringify({
      city: location.city,
      latitude: location.latitude,
      longitude: location.longitude,
    }),
  });
}

export async function fetchTelegramTasks(): Promise<TelegramTaskItem[]> {
  const res = await authorizedJson<{ tasks?: TelegramTaskItem[] }>('/api/notifications/telegram/tasks', { method: 'GET' });
  return Array.isArray(res.tasks) ? res.tasks : [];
}

export async function deleteTelegramTask(id: string): Promise<TelegramTaskItem[]> {
  const res = await authorizedJson<{ tasks?: TelegramTaskItem[] }>(
    `/api/notifications/telegram/tasks?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', body: JSON.stringify({ id }) }
  );
  return Array.isArray(res.tasks) ? res.tasks : [];
}

export async function clearFinishedTelegramTasks(): Promise<TelegramTaskItem[]> {
  const res = await authorizedJson<{ tasks?: TelegramTaskItem[] }>('/api/notifications/telegram/tasks', {
    method: 'POST',
    body: JSON.stringify({ clearFinished: true }),
  });
  return Array.isArray(res.tasks) ? res.tasks : [];
}

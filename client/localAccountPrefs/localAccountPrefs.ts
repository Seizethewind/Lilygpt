import type { VerifierProviderMode } from '../agentTypes/agentTypes.ts';
import type { TelegramNotificationPrefs, WeatherLocationPref } from '../notificationTypes/notificationTypes.ts';

const ALERTS_PREF_KEY = 'lilyai.gmail.alerts.v1';
const AGE_VERIFIED_KEY = 'lilyai.age13.v1';
const VERIFIER_MODE_KEY = 'lilygpt.verifier.mode.v1';
const MAX_RETRIES_KEY = 'lilygpt.verifier.retries.v1';
const TELEGRAM_PREFS_KEY = 'lilygpt.telegram.prefs.v1';
const WEATHER_LOC_KEY = 'lilygpt.weather.location.v1';

const DEFAULT_TELEGRAM_PREFS: TelegramNotificationPrefs = {
  enabled: true,
  categories: {
    chatSummaries: true,
    taskAndApprovalAlerts: true,
    routineDigests: true,
  },
};

function parseVerifierMode(raw: string | null): VerifierProviderMode {
  return raw === 'gemini' || raw === 'router' ? raw : 'auto';
}

function parseMaxRetries(raw: string | null): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 10;
  return Math.min(10, Math.max(1, Math.round(num)));
}

function parseTelegramPrefs(raw: string | null): TelegramNotificationPrefs {
  if (!raw) return DEFAULT_TELEGRAM_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<TelegramNotificationPrefs>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      categories: {
        chatSummaries: typeof parsed.categories?.chatSummaries === 'boolean' ? parsed.categories.chatSummaries : true,
        taskAndApprovalAlerts:
          typeof parsed.categories?.taskAndApprovalAlerts === 'boolean'
            ? parsed.categories.taskAndApprovalAlerts
            : true,
        routineDigests: typeof parsed.categories?.routineDigests === 'boolean' ? parsed.categories.routineDigests : true,
      },
    };
  } catch {
    return DEFAULT_TELEGRAM_PREFS;
  }
}

function parseWeatherLocation(raw: string | null): WeatherLocationPref {
  if (!raw) return { city: '' };
  try {
    const parsed = JSON.parse(raw) as Partial<WeatherLocationPref>;
    return {
      city: typeof parsed.city === 'string' ? parsed.city : '',
      latitude: typeof parsed.latitude === 'number' ? parsed.latitude : undefined,
      longitude: typeof parsed.longitude === 'number' ? parsed.longitude : undefined,
    };
  } catch {
    return { city: '' };
  }
}

export function manageLocalAccountPrefs(
  op:
    | { mode: 'read' }
    | { mode: 'writeAlerts'; enabled: boolean }
    | { mode: 'writeAgeVerified'; verified: boolean }
    | { mode: 'writeVerifierMode'; provider: VerifierProviderMode }
    | { mode: 'writeMaxRetries'; retries: number }
    | { mode: 'writeTelegramPrefs'; prefs: TelegramNotificationPrefs }
    | { mode: 'writeWeatherLocation'; location: WeatherLocationPref }
): {
  alertsEnabled: boolean;
  ageVerified13Plus: boolean;
  verifierMode: VerifierProviderMode;
  maxVerificationRetries: number;
  telegramPrefs: TelegramNotificationPrefs;
  weatherLocation: WeatherLocationPref;
} {
  try {
    if (op.mode === 'writeAlerts') {
      window.localStorage.setItem(ALERTS_PREF_KEY, String(op.enabled));
    } else if (op.mode === 'writeAgeVerified') {
      if (op.verified) window.localStorage.setItem(AGE_VERIFIED_KEY, 'true');
      else window.localStorage.removeItem(AGE_VERIFIED_KEY);
    } else if (op.mode === 'writeVerifierMode') {
      window.localStorage.setItem(VERIFIER_MODE_KEY, op.provider);
    } else if (op.mode === 'writeMaxRetries') {
      const clamped = Math.min(10, Math.max(1, Math.round(op.retries)));
      window.localStorage.setItem(MAX_RETRIES_KEY, String(clamped));
    } else if (op.mode === 'writeTelegramPrefs') {
      window.localStorage.setItem(TELEGRAM_PREFS_KEY, JSON.stringify(op.prefs));
    } else if (op.mode === 'writeWeatherLocation') {
      window.localStorage.setItem(WEATHER_LOC_KEY, JSON.stringify(op.location));
    }
    return {
      alertsEnabled: window.localStorage.getItem(ALERTS_PREF_KEY) === 'true',
      ageVerified13Plus: window.localStorage.getItem(AGE_VERIFIED_KEY) === 'true',
      verifierMode: parseVerifierMode(window.localStorage.getItem(VERIFIER_MODE_KEY)),
      maxVerificationRetries: parseMaxRetries(window.localStorage.getItem(MAX_RETRIES_KEY)),
      telegramPrefs: parseTelegramPrefs(window.localStorage.getItem(TELEGRAM_PREFS_KEY)),
      weatherLocation: parseWeatherLocation(window.localStorage.getItem(WEATHER_LOC_KEY)),
    };
  } catch {
    return {
      alertsEnabled: false,
      ageVerified13Plus: false,
      verifierMode: 'auto',
      maxVerificationRetries: 10,
      telegramPrefs: DEFAULT_TELEGRAM_PREFS,
      weatherLocation: { city: '' },
    };
  }
}

export type NotificationKind = 'Complete' | 'Failed' | 'Notice';

export type NotificationCategory = 'chat' | 'task' | 'routine';

export interface TelegramCategoryPrefs {
  chatSummaries: boolean;
  taskAndApprovalAlerts: boolean;
  routineDigests: boolean;
}

export interface TelegramNotificationPrefs {
  enabled: boolean;
  categories: TelegramCategoryPrefs;
}

export interface WeatherLocationPref {
  city: string;
  latitude?: number;
  longitude?: number;
}

export interface TelegramChannelStatus {
  botConfigured: boolean;
  botSource: 'stored' | 'environment' | 'none';
  botUsername: string;
  maskedToken: string;
  paired: boolean;
  pairedLabel: string;
  hasPendingPair: boolean;
  webhookEnabled?: boolean;
  webhookUrl?: string;
  deepLink: string;
}

export interface WeatherForecastSummary {
  locationLabel: string;
  condition: string;
  temperatureC: number | null;
  summary: string;
  bullets: string[];
}

export interface NotificationChannelOverride {
  gmail?: boolean;
  telegram?: boolean;
}

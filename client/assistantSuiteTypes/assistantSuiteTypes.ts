export type StandingRuleCategory = 'general' | 'email' | 'schedule' | 'style';

export interface StandingRule {
  id: string;
  text: string;
  category: StandingRuleCategory;
  enabled: boolean;
  createdAt: string;
}

export type RoutineKind = 'morning_digest' | 'weather_forecast' | 'inbox_cleanup' | 'custom_prompt';
export type RoutineCadence = 'daily' | 'weekly';

export interface ScheduledRoutine {
  id: string;
  title: string;
  kind: RoutineKind;
  cadence: RoutineCadence;
  prompt: string;
  sendEmailDigest: boolean;
  sendTelegramDigest?: boolean;
  enabled: boolean;
  lastRunAt?: string;
  lastSummary?: string;
}

export interface RoutinesPanelState {
  routines: ScheduledRoutine[];
  runningId: string | null;
  routineError: string | null;
  executeRoutine: (routine: ScheduledRoutine) => Promise<void>;
  toggleRoutine: (id: string) => void;
  toggleDigestEmail: (id: string) => void;
  toggleDigestTelegram: (id: string) => void;
  addCustomRoutine: (title: string, cadence: RoutineCadence, prompt: string) => void;
  deleteRoutine: (id: string) => void;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  description?: string;
  htmlLink?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
}

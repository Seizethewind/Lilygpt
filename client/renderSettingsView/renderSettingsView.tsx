import { useState } from 'react';
import type {
  ComputeEngineMode,
  GoogleAccountState,
  LocalModelPreset,
  LocalModelPresetId,
  LocalModelState,
  RouterStatusInfo,
  StorageVaultStats,
  ThemePreference,
  VerifierProviderMode,
  VerifierStatusInfo,
  WorkspaceConfirmRequest,
} from '../agentTypes/agentTypes.ts';
import type { SupabaseSyncStatus } from '../historyTypes/historyTypes.ts';
import type { TelegramNotificationPrefs, WeatherLocationPref } from '../notificationTypes/notificationTypes.ts';
import { RenderAccountSettings } from '../renderAccountSettings/renderAccountSettings.tsx';
import { RenderEngineSettings } from '../renderEngineSettings/renderEngineSettings.tsx';
import { RenderLilyAiStudioCard } from '../renderLilyAiStudioCard/renderLilyAiStudioCard.tsx';
import { RenderServerEnvSettings } from '../renderServerEnvSettings/renderServerEnvSettings.tsx';
import { RenderStandingRulesCard } from '../renderStandingRulesCard/renderStandingRulesCard.tsx';
import { RenderTelegramSettingsCard } from '../telegram/RenderTelegramSettingsCard.tsx';

const THEME_OPTIONS: Array<{ id: ThemePreference; label: string; iconPath: string }> = [
  { id: 'system', label: 'Auto', iconPath: 'M3 5h18v12H3z M8 21h8M12 17v4' },
  { id: 'light', label: 'Light', iconPath: 'M12 3v2M12 19v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M3 12h2M19 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41 M12 8a4 4 0 100 8 4 4 0 000-8z' },
  { id: 'dark', label: 'Dark', iconPath: 'M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z' },
];

export function RenderSettingsView(props: {
  routerStatus: RouterStatusInfo;
  verifierStatus: VerifierStatusInfo;
  themePreference: ThemePreference;
  engineMode: ComputeEngineMode;
  presets: LocalModelPreset[];
  modelState: LocalModelState;
  verifierMode: VerifierProviderMode;
  maxVerificationRetries: number;
  episodicMemoryCount: number;
  googleAccount: GoogleAccountState;
  vaultStats: StorageVaultStats;
  supabaseSyncStatus: SupabaseSyncStatus;
  telegramPrefs: TelegramNotificationPrefs;
  weatherLocation: WeatherLocationPref;
  onUpdateTelegramPrefs: (prefs: TelegramNotificationPrefs) => void;
  onUpdateWeatherLocation: (location: WeatherLocationPref) => void;
  onChangeTheme: (theme: ThemePreference) => void;
  onChangeEngineMode: (mode: ComputeEngineMode) => void;
  onSelectPreset: (id: LocalModelPresetId) => void;
  onLoadModel: () => void;
  onUnloadModel: () => void;
  onChangeVerifierMode: (mode: VerifierProviderMode) => void;
  onChangeMaxRetries: (retries: number) => void;
  onClearEpisodicMemory: () => void;
  onRefreshStatus: () => Promise<void>;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onToggleAlerts: (enabled: boolean) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
}) {
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await props.onRefreshStatus();
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <section className="mx-auto w-full max-w-2xl space-y-5 p-4 sm:p-6">
      <header className="flex items-center gap-2 border-b border-slate-200 dark:border-[#252A41] pb-3.5">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33h0a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h0a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82v0a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" />
        </svg>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
      </header>

      <RenderAccountSettings
        account={props.googleAccount} vaultStats={props.vaultStats}
        onGoogleSignIn={props.onGoogleSignIn} onGoogleSignOut={props.onGoogleSignOut}
        onToggleAlerts={props.onToggleAlerts} onExportBackup={props.onExportBackup} onImportBackup={props.onImportBackup}
      />

      <RenderTelegramSettingsCard
        telegramPrefs={props.telegramPrefs} weatherLocation={props.weatherLocation}
        onUpdateTelegramPrefs={props.onUpdateTelegramPrefs} onUpdateWeatherLocation={props.onUpdateWeatherLocation}
        onRequestConfirm={props.onRequestConfirm}
      />

      <RenderLilyAiStudioCard />

      <RenderStandingRulesCard />

      <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-2.5">
        <span className="block text-sm font-semibold text-slate-900 dark:text-white">Theme</span>
        <div
          role="radiogroup"
          aria-label="Theme"
          className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-100 dark:bg-[#0D0F1A] p-1"
        >
          {THEME_OPTIONS.map((option) => {
            const isActive = props.themePreference === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => props.onChangeTheme(option.id)}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E2238] dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d={option.iconPath} />
                </svg>
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <RenderEngineSettings
        engineMode={props.engineMode}
        presets={props.presets}
        modelState={props.modelState}
        verifierMode={props.verifierMode}
        verifierStatus={props.verifierStatus}
        maxVerificationRetries={props.maxVerificationRetries}
        episodicMemoryCount={props.episodicMemoryCount}
        onChangeEngineMode={props.onChangeEngineMode}
        onSelectPreset={props.onSelectPreset}
        onLoadModel={props.onLoadModel}
        onUnloadModel={props.onUnloadModel}
        onChangeVerifierMode={props.onChangeVerifierMode}
        onChangeMaxRetries={props.onChangeMaxRetries}
        onClearEpisodicMemory={props.onClearEpisodicMemory}
      />

      <RenderServerEnvSettings
        onRequestConfirm={props.onRequestConfirm}
        onEnvUpdated={props.onRefreshStatus}
      />

      <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-[#252A41] pb-3">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Status</span>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={handleRefresh}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
            </svg>
            <span>{isRefreshing ? 'Syncing' : 'Refresh'}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-[#252A41] text-sm">
          <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
            <span className="text-slate-700 dark:text-slate-200">Router</span>
            <span className={`text-xs font-medium tabular-nums ${props.routerStatus.configured ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400'}`}>
              {props.routerStatus.configured ? `Ready (${props.routerStatus.keyCount})` : 'Unset'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-slate-700 dark:text-slate-200">Gemini (fallback)</span>
            <span className={`text-xs font-medium ${props.verifierStatus.geminiConfigured ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400'}`}>
              {props.verifierStatus.geminiConfigured ? 'Ready' : 'Unset'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
            <span className="text-slate-700 dark:text-slate-200">Supabase (memory)</span>
            <span className={`text-xs font-medium tabular-nums ${props.supabaseSyncStatus.configured ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400'}`}>
              {props.supabaseSyncStatus.configured
                ? `Ready (${props.supabaseSyncStatus.counts?.memories ?? 0})`
                : 'Unset'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

import type {
  ComputeEngineMode, LocalModelPreset, LocalModelPresetId, LocalModelState,
  VerifierProviderMode, VerifierStatusInfo,
} from '../agentTypes/agentTypes.ts';

export function RenderEngineSettings(props: {
  engineMode: ComputeEngineMode;
  presets: LocalModelPreset[];
  modelState: LocalModelState;
  verifierMode: VerifierProviderMode;
  verifierStatus: VerifierStatusInfo;
  maxVerificationRetries: number;
  episodicMemoryCount: number;
  onChangeEngineMode: (mode: ComputeEngineMode) => void;
  onSelectPreset: (id: LocalModelPresetId) => void;
  onLoadModel: () => void;
  onUnloadModel: () => void;
  onChangeVerifierMode: (mode: VerifierProviderMode) => void;
  onChangeMaxRetries: (retries: number) => void;
  onClearEpisodicMemory: () => void;
}) {
  const geminiLabel = props.verifierStatus.geminiConfigured ? 'Gemini (fallback): Ready' : 'Gemini (fallback): Unset';
  const routerLabel = props.verifierStatus.routerConfigured
    ? `Router (${props.verifierStatus.routerModel}): Ready`
    : 'Router: Unset';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-5">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true">
              <rect x="4" y="4" width="16" height="16" rx="2" /><rect x="9" y="9" width="6" height="6" />
            </svg>
            <span>Chat Engine (Chats & Text Docs)</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Memory: {props.episodicMemoryCount}</span>
            {props.episodicMemoryCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button type="button" onClick={props.onClearEpisodicMemory} className="text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0">
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-100 dark:bg-[#0D0F1A] p-1">
          {([
            { id: 'router', label: 'Router' },
            { id: 'local-webgpu', label: 'Local WebGPU' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => props.onChangeEngineMode(opt.id)}
              className={`min-h-[40px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                props.engineMode === opt.id
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E2238] dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {props.engineMode === 'local-webgpu' && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Local model"
                value={props.modelState.presetId}
                disabled={props.modelState.status === 'loading'}
                onChange={(e) => props.onSelectPreset(e.target.value as LocalModelPresetId)}
                className="min-h-[40px] flex-1 min-w-[160px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-3 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                {props.presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label} ({preset.parameterLabel})
                  </option>
                ))}
              </select>
              {props.modelState.status === 'ready' ? (
                <button type="button" onClick={props.onUnloadModel} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#252A41] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#181B2C] whitespace-nowrap shrink-0">
                  Unload
                </button>
              ) : (
                <button
                  type="button"
                  disabled={props.modelState.status === 'loading'}
                  onClick={props.onLoadModel}
                  className="min-h-[40px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 text-xs font-medium text-white hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {props.modelState.status === 'loading' ? `${props.modelState.progressPercent}%` : 'Load'}
                </button>
              )}
            </div>

            {props.modelState.status === 'loading' && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#181B2C]">
                <div className="h-full bg-gradient-to-r from-indigo-600 to-violet-600 transition-all" style={{ width: `${Math.max(4, props.modelState.progressPercent)}%` }} />
              </div>
            )}

            {props.modelState.error && <p className="text-xs text-red-700 dark:text-red-400">{props.modelState.error}</p>}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-100 dark:border-[#252A41] pt-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true">
              <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>Fact-Check, Web Search & PDF Specialist</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {routerLabel} <span aria-hidden="true">·</span> {geminiLabel}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-100 dark:bg-[#0D0F1A] p-1">
          {([
            { id: 'auto', label: 'Auto' },
            { id: 'gemini', label: 'Gemini' },
            { id: 'router', label: 'Router' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => props.onChangeVerifierMode(opt.id)}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                props.verifierMode === opt.id
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E2238] dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Auto tries every router key first and uses Gemini only if they all fail.
        </p>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="min-w-0">
            <span className="block text-xs font-medium text-slate-800 dark:text-slate-200">Fact-Check Retry Limit</span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">Forces main model to correct errors before reporting outcome</span>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] p-1 shrink-0">
            <button
              type="button"
              aria-label="Decrease max retries"
              disabled={props.maxVerificationRetries <= 1}
              onClick={() => props.onChangeMaxRetries(props.maxVerificationRetries - 1)}
              className="min-h-[36px] min-w-[36px] rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1E2238] disabled:opacity-40"
            >
              -
            </button>
            <span className="min-w-[44px] text-center font-mono text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
              {props.maxVerificationRetries}/10
            </span>
            <button
              type="button"
              aria-label="Increase max retries"
              disabled={props.maxVerificationRetries >= 10}
              onClick={() => props.onChangeMaxRetries(props.maxVerificationRetries + 1)}
              className="min-h-[36px] min-w-[36px] rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1E2238] disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

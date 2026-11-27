import type {
  ComputeEngineMode,
  ExecutionRuntimeState,
  LocalModelPreset,
  LocalModelPresetId,
  LocalModelState,
  ModalStatusInfo,
  ThemePreference,
  VerifierProviderMode,
  VerifierStatusInfo,
} from '../agentTypes/agentTypes.ts';

export function RenderModelBar(props: {
  engineMode: ComputeEngineMode;
  modalStatus: ModalStatusInfo;
  presets: LocalModelPreset[];
  modelState: LocalModelState;
  runtimeState: ExecutionRuntimeState;
  verifierMode: VerifierProviderMode;
  verifierStatus: VerifierStatusInfo;
  themePreference: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  onChangeEngineMode: (mode: ComputeEngineMode) => void;
  onSelectPreset: (id: LocalModelPresetId) => void;
  onLoadModel: () => void;
  onUnloadModel: () => void;
  onChangeVerifierMode: (mode: VerifierProviderMode) => void;
}) {
  const activePreset =
    props.presets.find((p) => p.id === props.modelState.presetId) ?? props.presets[0];

  const localStatusText =
    props.modelState.status === 'ready'
      ? `Ready (${props.modelState.backend === 'webgpu' ? 'WebGPU' : 'WASM'})`
      : props.modelState.status === 'loading'
        ? `${props.modelState.progressPercent}%`
        : props.modelState.status === 'error'
          ? 'Load failed'
          : 'Not loaded';

  const modalStatusText = props.modalStatus.configured
    ? `${props.modalStatus.keyCount} key(s) · Next slot ${props.modalStatus.nextSlot}${props.modalStatus.lastUsedSlot ? ` · Last slot ${props.modalStatus.lastUsedSlot}` : ''}`
    : 'Secrets missing (MODAL_API_URL / MODAL_API_KEYS)';

  const cycleTheme = () => {
    const next =
      props.themePreference === 'system'
        ? 'light'
        : props.themePreference === 'light'
          ? 'dark'
          : 'system';
    props.onChangeTheme(next);
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/90 dark:bg-[#11131F]/90 px-4 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="compute-engine-select" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Engine
          </label>
          <select
            id="compute-engine-select"
            value={props.engineMode}
            onChange={(e) => props.onChangeEngineMode(e.target.value as ComputeEngineMode)}
            className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
          >
            <option value="modal">Modal Cloud GPU (Primary)</option>
            <option value="local-webgpu">Local Browser WebGPU</option>
          </select>

          {props.engineMode === 'modal' ? (
            <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {modalStatusText}
            </span>
          ) : (
            <>
              <select
                id="local-model-select"
                value={props.modelState.presetId}
                disabled={props.modelState.status === 'loading'}
                onChange={(e) => props.onSelectPreset(e.target.value as LocalModelPresetId)}
                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                {props.presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label} · {preset.parameterLabel}
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{localStatusText}</span>
              {props.modelState.status === 'ready' ? (
                <button
                  type="button"
                  onClick={props.onUnloadModel}
                  className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#181B2C] whitespace-nowrap shrink-0"
                >
                  Unload
                </button>
              ) : (
                <button
                  type="button"
                  disabled={props.modelState.status === 'loading'}
                  onClick={props.onLoadModel}
                  className="min-h-[36px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {props.modelState.status === 'loading' ? 'Loading Weights...' : 'Load Model'}
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="verifier-mode-select" className="text-slate-500 dark:text-slate-400">
            Correction AI
          </label>
          <select
            id="verifier-mode-select"
            value={props.verifierMode}
            onChange={(e) => props.onChangeVerifierMode(e.target.value as VerifierProviderMode)}
            className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
          >
            <option value="auto">Auto</option>
            <option value="gemini">
              Gemini {props.verifierStatus.geminiConfigured ? '(Configured)' : '(Missing Secret)'}
            </option>
            <option value="router">
              Router {props.verifierStatus.routerConfigured ? `(${props.verifierStatus.routerModel})` : '(Missing Secret)'}
            </option>
          </select>
          <button
            type="button"
            onClick={cycleTheme}
            className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#181B2C] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 dark:hover:border-indigo-500 whitespace-nowrap shrink-0"
          >
            Theme: {props.themePreference === 'system' ? 'Auto' : props.themePreference === 'light' ? 'Light' : 'Dark'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          {props.engineMode === 'modal'
            ? `Model: ${props.modalStatus.model} · Round-robin k1..kn rotation with automatic failover`
            : activePreset.summary}
        </span>
        <span>
          Sandbox:{' '}
          <strong className="font-medium text-slate-800 dark:text-slate-200">
            {props.runtimeState.crossOriginIsolated
              ? 'WebContainer (Node.js Ready)'
              : 'Worker Sandbox (Iframe Fallback)'}
          </strong>
        </span>
      </div>

      {props.engineMode === 'local-webgpu' && props.modelState.status === 'loading' && (
        <div className="space-y-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#181B2C]">
            <div
              className="h-full bg-gradient-to-r from-indigo-600 to-violet-600 transition-all"
              style={{ width: `${Math.max(4, props.modelState.progressPercent)}%` }}
            />
          </div>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{props.modelState.progressMessage}</p>
        </div>
      )}

      {props.engineMode === 'local-webgpu' && props.modelState.error && (
        <p className="text-xs text-red-700 dark:text-red-400">{props.modelState.error}</p>
      )}
    </div>
  );
}

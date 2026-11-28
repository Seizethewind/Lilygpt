import { useCallback, useEffect, useState } from 'react';
import type { ServerEnvEntry, WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';
import { runServerEnvRequest } from '../serverEnvService/serverEnvService.ts';

const PRESET_NAMES = [
  'MODAL_API_KEYS', 'MODAL_API_URL', 'MODAL_MODEL',
  'GEMINI_API_KEY', 'VERIFIER_ROUTER_URL', 'VERIFIER_API_KEY', 'VERIFIER_MODEL',
];

export function RenderServerEnvSettings(props: {
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onEnvUpdated: () => Promise<void>;
}) {
  const [entries, setEntries] = useState<ServerEnvEntry[]>([]);
  const [varName, setVarName] = useState('MODAL_API_KEYS');
  const [rawValue, setRawValue] = useState('');
  const [showValue, setShowValue] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadEntries = useCallback(async () => {
    setIsLoading(true);
    try {
      setEntries(await runServerEnvRequest({ mode: 'list' }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load server env.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { loadEntries(); }, [loadEntries]);

  const draftKeys = rawValue.split(',').map((v) => v.trim()).filter(Boolean);

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      setEntries(await runServerEnvRequest({ mode: 'set', name: varName, value: rawValue }));
      setRawValue('');
      setNotice(`Saved ${varName.trim().toUpperCase()} (${draftKeys.length} ${draftKeys.length === 1 ? 'value' : 'keys'}) in server memory.`);
      await props.onEnvUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save server env.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = (entry: ServerEnvEntry) => {
    props.onRequestConfirm({
      title: `Clear ${entry.name}?`,
      summary: 'Remove this variable from running server memory.',
      details: [`Variable: ${entry.name}`, `Current: ${entry.maskedPreview || 'Configured'}`],
      confirmLabel: 'Clear Env',
      danger: true,
      onConfirm: async () => {
        setEntries(await runServerEnvRequest({ mode: 'clear', name: entry.name }));
        setNotice(`Cleared ${entry.name} from server memory.`);
        await props.onEnvUpdated();
      },
    });
  };

  const inputCls = 'w-full rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true">
            <rect x="2" y="3" width="20" height="8" rx="2" /><rect x="2" y="13" width="20" height="8" rx="2" /><path d="M6 7h.01M6 17h.01" />
          </svg>
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Server Env</span>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">Server memory only · Comma-separated rotation</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {PRESET_NAMES.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => { setVarName(preset); setError(null); setNotice(null); }}
            className={`min-h-[32px] rounded-lg border px-2.5 font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              varName.trim().toUpperCase() === preset
                ? 'border-indigo-500 bg-indigo-600 text-white'
                : 'border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2238]'
            }`}
          >
            {preset}
          </button>
        ))}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
        <div className="space-y-1">
          <label htmlFor="env-var-name" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Variable Name</label>
          <input id="env-var-name" type="text" value={varName} onChange={(e) => setVarName(e.target.value.toUpperCase())} placeholder="CUSTOM_API_KEYS" className={inputCls} />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="env-var-value" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Value</label>
            {draftKeys.length > 0 && (
              <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 tabular-nums">
                {draftKeys.length} {draftKeys.length === 1 ? 'value' : 'keys'}
              </span>
            )}
          </div>
          <div className="relative flex items-center">
            <input id="env-var-value" type={showValue ? 'text' : 'password'} value={rawValue} onChange={(e) => setRawValue(e.target.value)} placeholder="key1,key2,key3" className={`${inputCls} pr-9`} />
            <button
              type="button"
              aria-label={showValue ? 'Hide value' : 'Show value'}
              onClick={() => setShowValue((v) => !v)}
              className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={isSaving || !varName.trim() || draftKeys.length === 0}
          onClick={handleSave}
          className="min-h-[38px] rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          {isSaving ? 'Saving...' : 'Save Env'}
        </button>
      </div>

      {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
      {notice && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{notice}</p>}

      <div className="divide-y divide-slate-100 dark:divide-[#252A41] border-t border-slate-100 dark:border-[#252A41] pt-1">
        {isLoading && entries.length === 0 ? (
          <p className="py-3 text-xs text-slate-500 dark:text-slate-400">Loading server environment...</p>
        ) : entries.map((entry) => (
          <div key={entry.name} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
            <div className="min-w-0">
              <span className="font-mono font-medium text-slate-800 dark:text-slate-100">{entry.name}</span>
              <span className="ml-2 text-slate-400">{entry.isPreset ? 'Preset' : 'Custom'}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className={`font-mono tabular-nums ${entry.isSet ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400'}`}>
                {entry.isSet ? `${entry.maskedPreview}${entry.keyCount > 1 ? ` · Slot #${entry.nextSlot}` : ''}` : 'Unset'}
              </span>
              <button
                type="button"
                onClick={() => { setVarName(entry.name); setError(null); setNotice(null); }}
                className="min-h-[30px] rounded-lg border border-slate-200 dark:border-[#252A41] px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2238] whitespace-nowrap"
              >
                Edit
              </button>
              {entry.isSet && (
                <button
                  type="button"
                  onClick={() => handleClear(entry)}
                  className="min-h-[30px] rounded-lg border border-red-200 dark:border-red-900/50 px-2.5 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

import { useState } from 'react';
import type { ProviderMeta } from '../providerPoolMeta/providerPoolMeta.ts';
import type { ProviderEntryDraft } from '../providerPoolTypes/providerPoolTypes.ts';

const inputCls =
  'w-full rounded-xl border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none';
const labelCls = 'block text-xs font-medium text-slate-700 dark:text-slate-200';

const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

function normalizeUrlField(raw: string): string {
  const cleaned = raw.replace(INVISIBLE_CHARS_RE, '').trim();
  if (!cleaned) return '';
  return /^[a-z]+:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
}

export function RenderProviderEntryForm(props: {
  meta: ProviderMeta;
  initial: ProviderEntryDraft;
  isSaving: boolean;
  onSubmit: (draft: ProviderEntryDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ProviderEntryDraft>(props.initial);
  const [showKey, setShowKey] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const isEditing = Boolean(props.initial.id);
  const keyRequired = props.meta.keyRequired !== false;
  const canSave =
    draft.label.trim().length > 0 &&
    (!keyRequired || isEditing || draft.apiKey.trim().length > 0) &&
    (!props.meta.hasUrl || draft.url.trim().length > 0);
  const update = (patch: Partial<ProviderEntryDraft>) => setDraft((prev) => ({ ...prev, ...patch }));

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave || props.isSaving) return;
    if (!props.meta.hasUrl) {
      props.onSubmit(draft);
      return;
    }
    const normalizedUrl = normalizeUrlField(draft.url);
    try {
      const parsed = new URL(normalizedUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setUrlError('URL must start with http:// or https://');
        return;
      }
    } catch {
      setUrlError('Please enter a valid URL (e.g. https://example.com/v1).');
      return;
    }
    setUrlError(null);
    props.onSubmit({ ...draft, url: normalizedUrl });
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="space-y-2.5 rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20 p-3"
    >
      <div className="space-y-1">
        <label className={labelCls}>Label</label>
        <input type="text" value={draft.label} onChange={(e) => update({ label: e.target.value })} placeholder="key1" maxLength={40} className={inputCls} />
      </div>

      <div className="space-y-1">
        <label className={labelCls}>{props.meta.keyLabel ?? 'API key'}</label>
        <div className="relative flex items-center">
          <input
            type={showKey ? 'text' : 'password'}
            value={draft.apiKey}
            onChange={(e) => update({ apiKey: e.target.value })}
            placeholder={isEditing ? 'Leave blank to keep the saved secret' : (props.meta.keyPlaceholder ?? 'Paste key')}
            autoComplete="off"
            className={`${inputCls} pr-14`}
          />
          <button
            type="button"
            onClick={() => setShowKey((value) => !value)}
            className="absolute right-2 min-h-[28px] rounded-md px-2 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            {showKey ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {props.meta.hasUrl && (
        <div className="space-y-1">
          <label className={labelCls}>{props.meta.urlLabel ?? 'URL'}</label>
          <input
            type="text"
            inputMode="url"
            spellCheck={false}
            value={draft.url}
            onChange={(e) => { setUrlError(null); update({ url: e.target.value }); }}
            placeholder={props.meta.urlPlaceholder}
            autoCapitalize="none"
            className={inputCls}
          />
          {urlError && <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{urlError}</p>}
        </div>
      )}

      {props.meta.hasModel && (
        <div className="space-y-1">
          <label className={labelCls}>{props.meta.modelLabel ?? 'Model (optional)'}</label>
          <input type="text" value={draft.model} onChange={(e) => update({ model: e.target.value })} placeholder={props.meta.modelPlaceholder} autoCapitalize="none" className={inputCls} />
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={!canSave || props.isSaving}
          className="min-h-[38px] rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          {props.isSaving ? 'Saving...' : isEditing ? 'Update entry' : 'Save entry'}
        </button>
        <button
          type="button"
          onClick={props.onCancel}
          className="min-h-[38px] rounded-xl border border-slate-200 dark:border-[#252A41] px-4 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

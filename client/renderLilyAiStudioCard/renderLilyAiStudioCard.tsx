import { useEffect, useState } from 'react';
import { LILYAI_DEFAULT_TELEGRAM_CHANNEL, LILYAI_DEFAULT_WEB_CHANNEL } from '../../LilyAi/channels.ts';
import { LILYAI_DEFAULT_GUARDRAILS } from '../../LilyAi/guardrails.ts';
import type { LilyAiProfileOverrides, LilyAiTonePreset } from '../../LilyAi/lilyAiTypes.ts';
import { loadLocalLilyAiOverrides, sanitizeLilyAiOverrides, saveLocalLilyAiOverrides } from '../../LilyAi/overrideSanitizer.ts';
import { LILYAI_DEFAULT_PERSONALITY, LILYAI_TONE_PRESETS } from '../../LilyAi/personality.ts';
import { LILYAI_DEFAULT_RESPONSE_STYLE } from '../../LilyAi/response.ts';
import { LILYAI_DEFAULT_ROLE } from '../../LilyAi/role.ts';
import { fetchLilyAiProfile, resetLilyAiProfileRemote, saveLilyAiProfileRemote } from '../lilyAiService/lilyAiService.ts';
import { RenderLilyAiPromptPreview } from './renderLilyAiPromptPreview.tsx';

const TONE_KEYS: LilyAiTonePreset[] = ['warm-sharp', 'executive', 'companion', 'technical'];

export function RenderLilyAiStudioCard() {
  const [draft, setDraft] = useState<LilyAiProfileOverrides>(() => loadLocalLilyAiOverrides());
  const [isSaving, setIsSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void fetchLilyAiProfile()
      .then((res) => {
        if (active) setDraft(res.overrides);
      })
      .catch(() => {
        // Offline or unauthenticated fallback uses localStorage overrides
      });
    return () => {
      active = false;
    };
  }, []);

  const activePreset: LilyAiTonePreset = draft.tonePreset ?? 'warm-sharp';

  const updateField = <K extends keyof LilyAiProfileOverrides>(key: K, value: LilyAiProfileOverrides[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (notice) setNotice(null);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setNotice(null);
    const clean = sanitizeLilyAiOverrides(draft);
    saveLocalLilyAiOverrides(clean);
    try {
      const res = await saveLilyAiProfileRemote(clean);
      setDraft(res.overrides);
      setNotice({ kind: 'ok', text: 'Saved to Web Chat, Telegram, and Local.' });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Saved locally; cloud sync unavailable.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    setIsSaving(true);
    setNotice(null);
    saveLocalLilyAiOverrides({});
    try {
      await resetLilyAiProfileRemote();
      setDraft({});
      setNotice({ kind: 'ok', text: 'Restored default LilyAi persona.' });
    } catch (err) {
      setDraft({});
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Reset locally; cloud reset failed.' });
    } finally {
      setIsSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">LilyAi Agent Profile</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure LilyAi&apos;s personality, role, guardrails, and Web Chat vs Telegram voice.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
          >
            {showPreview ? 'Hide Preview' : 'Preview Prompt'}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleReset}
            className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#252A41] px-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Reset
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="min-h-[38px] rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {isSaving ? 'Saving' : 'Save'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-100 dark:border-[#252A41] pt-3.5">
        <label className="space-y-1">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Display Name</span>
          <input
            type="text"
            maxLength={40}
            value={draft.displayName ?? ''}
            onChange={(e) => updateField('displayName', e.target.value)}
            placeholder="LilyAi"
            className={inputClass}
          />
        </label>

        <div className="sm:col-span-2 space-y-1">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Tone Preset</span>
          <div
            role="radiogroup"
            aria-label="LilyAi tone preset"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-100 dark:bg-[#0D0F1A] p-1"
          >
            {TONE_KEYS.map((key) => {
              const selected = activePreset === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => updateField('tonePreset', key)}
                  className={`min-h-[34px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E2238] dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {LILYAI_TONE_PRESETS[key].label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{LILYAI_TONE_PRESETS[activePreset].summary}</p>
        </div>
      </div>

      <div className="space-y-3 border-t border-slate-100 dark:border-[#252A41] pt-3.5">
        <label className="block space-y-1">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Personality Notes</span>
          <textarea rows={2} maxLength={600} value={draft.personalityNotes ?? ''} onChange={(e) => updateField('personalityNotes', e.target.value)} placeholder={LILYAI_DEFAULT_PERSONALITY} className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Role Directive</span>
          <textarea rows={2} maxLength={800} value={draft.roleDirective ?? ''} onChange={(e) => updateField('roleDirective', e.target.value)} placeholder={LILYAI_DEFAULT_ROLE} className={inputClass} />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Response Craft</span>
            <textarea rows={2} maxLength={600} value={draft.responseStyle ?? ''} onChange={(e) => updateField('responseStyle', e.target.value)} placeholder={LILYAI_DEFAULT_RESPONSE_STYLE} className={inputClass} />
          </label>
          <label className="block space-y-1">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Guardrails &amp; Citations</span>
            <textarea rows={2} maxLength={600} value={draft.guardrailsNotes ?? ''} onChange={(e) => updateField('guardrailsNotes', e.target.value)} placeholder={LILYAI_DEFAULT_GUARDRAILS} className={inputClass} />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Web Chat Channel</span>
            <textarea rows={2} maxLength={500} value={draft.webChannelNotes ?? ''} onChange={(e) => updateField('webChannelNotes', e.target.value)} placeholder={LILYAI_DEFAULT_WEB_CHANNEL} className={inputClass} />
          </label>
          <label className="block space-y-1">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">Telegram Channel</span>
            <textarea rows={2} maxLength={500} value={draft.telegramChannelNotes ?? ''} onChange={(e) => updateField('telegramChannelNotes', e.target.value)} placeholder={LILYAI_DEFAULT_TELEGRAM_CHANNEL} className={inputClass} />
          </label>
        </div>
      </div>

      {notice && (
        <p role={notice.kind === 'err' ? 'alert' : 'status'} className={`text-xs font-medium ${notice.kind === 'ok' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
          {notice.kind === 'ok' ? 'Saved: ' : 'Notice: '}{notice.text}
        </p>
      )}

      {showPreview && <RenderLilyAiPromptPreview overrides={draft} />}
    </div>
  );
}

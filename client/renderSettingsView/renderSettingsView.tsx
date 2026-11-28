import { useState, type ReactNode } from 'react';
import type {
  ModalStatusInfo,
  StoredSecrets,
  ThemePreference,
  VerifierStatusInfo,
} from '../agentTypes/agentTypes.ts';
import { RenderSecretField } from '../renderSecretField/renderSecretField.tsx';

const THEME_OPTIONS: Array<{ id: ThemePreference; label: string }> = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

function StatusPill(props: { ok: boolean; okLabel: string; offLabel: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
        props.ok
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#252A41] dark:bg-[#16192A] dark:text-slate-400'
      }`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${props.ok ? 'bg-emerald-500' : 'bg-slate-400'}`} />
      {props.ok ? props.okLabel : props.offLabel}
    </span>
  );
}

function SettingsCard(props: {
  title: string;
  description: string;
  status?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-900/[0.03] dark:border-[#252A41] dark:bg-[#11131F] sm:p-6">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-slate-950 dark:text-white">{props.title}</h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{props.description}</p>
        </div>
        {props.status}
      </header>
      <div className="space-y-4">{props.children}</div>
    </section>
  );
}

export function RenderSettingsView(props: {
  secrets: StoredSecrets;
  modalStatus: ModalStatusInfo;
  verifierStatus: VerifierStatusInfo;
  themePreference: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  onSaveSecrets: (secrets: StoredSecrets) => void;
  onClearSecrets: () => void;
}) {
  const [draft, setDraft] = useState<StoredSecrets>(props.secrets);
  const [didSave, setDidSave] = useState(false);

  const update = (patch: Partial<StoredSecrets>) => {
    setDidSave(false);
    setDraft((prev) => ({ ...prev, ...patch }));
  };
  const keyRows = draft.modalApiKeys.length > 0 ? draft.modalApiKeys : [''];
  const setKeyAt = (index: number, value: string) =>
    update({ modalApiKeys: keyRows.map((key, i) => (i === index ? value : key)) });
  const removeKeyAt = (index: number) =>
    update({ modalApiKeys: keyRows.filter((_, i) => i !== index) });

  const handleSave = () => {
    props.onSaveSecrets({
      ...draft,
      modalApiUrl: draft.modalApiUrl.trim(),
      modalApiKeys: draft.modalApiKeys.map((key) => key.trim()).filter((key) => key.length > 0),
      modalModel: draft.modalModel.trim(),
      geminiApiKey: draft.geminiApiKey.trim(),
      verifierRouterUrl: draft.verifierRouterUrl.trim(),
      verifierApiKey: draft.verifierApiKey.trim(),
      verifierModel: draft.verifierModel.trim(),
    });
    setDidSave(true);
  };

  const handleClear = () => {
    props.onClearSecrets();
    setDraft({
      modalApiUrl: '',
      modalApiKeys: [],
      modalModel: '',
      geminiApiKey: '',
      verifierRouterUrl: '',
      verifierApiKey: '',
      verifierModel: '',
    });
    setDidSave(false);
  };

  const primaryButton =
    'min-h-[44px] rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-sm font-medium text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
  const secondaryButton =
    'min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-[#252A41] dark:bg-[#16192A] dark:text-slate-200 dark:hover:bg-[#1E2238]';

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Appearance and the secrets Lilygpt uses to reach your models.
        </p>
      </header>

      <SettingsCard title="Appearance" description="Match your device or pick a theme.">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#0D0F1A]">
          {THEME_OPTIONS.map((option) => {
            const isActive = props.themePreference === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => props.onChangeTheme(option.id)}
                className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E2238] dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </SettingsCard>

      <SettingsCard
        title="Modal GPU"
        description="Endpoint and rotating API keys for your Modal-hosted model."
        status={
          <StatusPill
            ok={props.modalStatus.configured}
            okLabel={`${props.modalStatus.keyCount} key${props.modalStatus.keyCount === 1 ? '' : 's'} ready`}
            offLabel="Not configured"
          />
        }
      >
        <RenderSecretField
          label="Modal API URL"
          value={draft.modalApiUrl}
          placeholder="https://your-workspace--app.modal.run"
          hint="Leave blank to use the server's MODAL_API_URL."
          onChange={(value) => update({ modalApiUrl: value })}
        />
        <RenderSecretField
          label="Model"
          value={draft.modalModel}
          placeholder="Qwen/Qwen3-0.6B"
          onChange={(value) => update({ modalModel: value })}
        />
        <div className="space-y-3">
          {keyRows.map((key, index) => (
            <RenderSecretField
              key={index}
              isSecret
              label={`Modal API key ${index + 1}`}
              value={key}
              placeholder="Paste key"
              onChange={(value) => setKeyAt(index, value)}
              onRemove={keyRows.length > 1 || key ? () => removeKeyAt(index) : undefined}
            />
          ))}
          <button type="button" onClick={() => update({ modalApiKeys: [...keyRows, ''] })} className={secondaryButton}>
            Add another key
          </button>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Keys rotate in order and fall back to the next one if a key fails.
          </p>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Gemini"
        description="Powers the tool-using agent and the default verifier."
        status={<StatusPill ok={props.verifierStatus.geminiConfigured} okLabel="Key available" offLabel="No key" />}
      >
        <RenderSecretField
          isSecret
          label="Gemini API key"
          value={draft.geminiApiKey}
          placeholder="AIza..."
          hint="Leave blank to use the server's GEMINI_API_KEY."
          onChange={(value) => update({ geminiApiKey: value })}
        />
      </SettingsCard>

      <SettingsCard
        title="Verifier router"
        description="Optional OpenAI-compatible endpoint used to audit drafts."
        status={<StatusPill ok={props.verifierStatus.routerConfigured} okLabel="Router ready" offLabel="Not configured" />}
      >
        <RenderSecretField
          label="Router URL"
          value={draft.verifierRouterUrl}
          placeholder="https://router.example.com/v1"
          onChange={(value) => update({ verifierRouterUrl: value })}
        />
        <RenderSecretField
          isSecret
          label="Router API key"
          value={draft.verifierApiKey}
          placeholder="Paste key"
          onChange={(value) => update({ verifierApiKey: value })}
        />
        <RenderSecretField
          label="Router model"
          value={draft.verifierModel}
          placeholder="gpt-4o-mini"
          onChange={(value) => update({ verifierModel: value })}
        />
      </SettingsCard>

      <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        Secrets are stored in this browser only and sent to your Lilygpt server with each request over your
        connection. Use HTTPS in production, and avoid saving keys on shared computers.
      </p>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/90 p-3 backdrop-blur-md dark:border-[#252A41] dark:bg-[#0D0F1A]/90 md:bottom-4">
        <button type="button" onClick={handleSave} className={primaryButton}>
          Save secrets
        </button>
        <button type="button" onClick={handleClear} className={secondaryButton}>
          Clear all
        </button>
        <span role="status" aria-live="polite" className="text-sm text-emerald-700 dark:text-emerald-300">
          {didSave ? 'Saved. Connection status refreshed.' : ''}
        </span>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import type { WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';
import { PROVIDER_META } from '../providerPoolMeta/providerPoolMeta.ts';
import { runProviderPoolRequest } from '../providerPoolService/providerPoolService.ts';
import type {
  ProviderEntryDraft,
  ProviderEntryView,
  ProviderId,
  ProviderPoolsData,
} from '../providerPoolTypes/providerPoolTypes.ts';
import { RenderInboundMcpCard } from '../renderInboundMcpCard/renderInboundMcpCard.tsx';
import { RenderProviderPoolCard } from '../renderProviderPoolCard/renderProviderPoolCard.tsx';

interface EditorState {
  provider: ProviderId;
  draft: ProviderEntryDraft;
}

export function RenderServerEnvSettings(props: {
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onEnvUpdated: () => Promise<void>;
}) {
  const [data, setData] = useState<ProviderPoolsData | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      setData(await runProviderPoolRequest({ mode: 'list' }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Server Env.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = (provider: ProviderId) => {
    setError(null);
    setNotice(null);
    setEditor({ provider, draft: { provider, label: '', apiKey: '', url: '', model: '' } });
  };

  const openEdit = (provider: ProviderId, entry: ProviderEntryView) => {
    setError(null);
    setNotice(null);
    setEditor({
      provider,
      draft: { provider, id: entry.id, label: entry.label, apiKey: '', url: entry.url, model: entry.model },
    });
  };

  const handleSave = async (draft: ProviderEntryDraft) => {
    if (isSaving) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      setData(await runProviderPoolRequest({ mode: 'save', draft }));
      setEditor(null);
      setNotice(`Saved "${draft.label.trim()}".`);
      await props.onEnvUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save entry.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = (provider: ProviderId, entry: ProviderEntryView) => {
    props.onRequestConfirm({
      title: `Delete "${entry.label}"?`,
      summary: 'Remove this entry from the rotation.',
      details: [`Key: ${entry.maskedKey}`, ...(entry.url ? [`URL: ${entry.url}`] : [])],
      confirmLabel: 'Delete entry',
      danger: true,
      onConfirm: async () => {
        setData(await runProviderPoolRequest({ mode: 'delete', provider, id: entry.id }));
        setEditor(null);
        setNotice(`Deleted "${entry.label}".`);
        await props.onEnvUpdated();
      },
    });
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true">
            <rect x="2" y="3" width="20" height="8" rx="2" /><rect x="2" y="13" width="20" height="8" rx="2" /><path d="M6 7h.01M6 17h.01" />
          </svg>
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Server Env</span>
        </div>
        {data && (
          <span className={`text-xs ${data.persistent ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-400'}`}>
            {data.persistent ? 'Saved in Cloudflare KV' : 'Memory only · resets on restart'}
          </span>
        )}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Each provider rotates its entries round-robin. If one fails, the next is tried.
      </p>

      {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
      {notice && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {isLoading && !data && <p className="text-xs text-slate-500 dark:text-slate-400">Loading server environment...</p>}

      <div className="space-y-3">
        {PROVIDER_META.map((meta) => (
          <RenderProviderPoolCard
            key={meta.id}
            meta={meta}
            pool={data?.pools.find((pool) => pool.provider === meta.id)}
            editorDraft={editor?.provider === meta.id ? editor.draft : null}
            isSaving={isSaving}
            onAdd={() => openNew(meta.id)}
            onEdit={(entry) => openEdit(meta.id, entry)}
            onDelete={(entry) => handleDelete(meta.id, entry)}
            onSave={handleSave}
            onCancel={() => setEditor(null)}
          />
        ))}
        <RenderInboundMcpCard onRequestConfirm={props.onRequestConfirm} />
      </div>
    </div>
  );
}

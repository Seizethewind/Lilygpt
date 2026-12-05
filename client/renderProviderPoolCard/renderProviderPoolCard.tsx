import { useState } from 'react';
import { discoverMcpTools } from '../mcpClientService/mcpClientService.ts';
import type { ProviderMeta } from '../providerPoolMeta/providerPoolMeta.ts';
import type {
  ProviderEntryDraft,
  ProviderEntryView,
  ProviderPoolView,
} from '../providerPoolTypes/providerPoolTypes.ts';
import { RenderProviderEntryForm } from '../renderProviderEntryForm/renderProviderEntryForm.tsx';

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

const badgeCls = 'rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide';

export function RenderProviderPoolCard(props: {
  meta: ProviderMeta;
  pool: ProviderPoolView | undefined;
  editorDraft: ProviderEntryDraft | null;
  isSaving: boolean;
  onAdd: () => void;
  onEdit: (entry: ProviderEntryView) => void;
  onDelete: (entry: ProviderEntryView) => void;
  onSave: (draft: ProviderEntryDraft) => void;
  onCancel: () => void;
}) {
  const entries = props.pool?.entries ?? [];
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testNotes, setTestNotes] = useState<Record<string, { ok: boolean; text: string }>>({});

  const handleTestMcp = async (entry: ProviderEntryView) => {
    setTestingId(entry.id);
    try {
      const res = await discoverMcpTools(entry.id);
      const srv = res.servers[0];
      if (!srv || !srv.ok) {
        setTestNotes((prev) => ({ ...prev, [entry.id]: { ok: false, text: srv?.error || 'Connection failed' } }));
      } else {
        setTestNotes((prev) => ({
          ...prev,
          [entry.id]: { ok: true, text: `Connected · ${srv.tools.length} tool(s)` },
        }));
      }
    } catch (err) {
      setTestNotes((prev) => ({
        ...prev,
        [entry.id]: { ok: false, text: err instanceof Error ? err.message : 'Test failed' },
      }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50/60 dark:bg-[#0D0F1A]/60 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">{props.meta.title}</span>
          <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">{props.meta.hint}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
          </span>
          {!props.editorDraft && (
            <button
              type="button"
              onClick={props.onAdd}
              className="min-h-[32px] rounded-lg bg-indigo-600 px-3 text-[11px] font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              Add entry
            </button>
          )}
        </div>
      </div>

      {entries.length === 0 && !props.editorDraft && (
        <p className="py-2 text-xs text-slate-500 dark:text-slate-400">No entries yet.</p>
      )}

      {entries.length > 0 && (
        <div className="divide-y divide-slate-100 dark:divide-[#252A41]">
          {entries.map((entry, index) => {
            const slot = index + 1;
            const isNext = entries.length > 1 && slot === props.pool?.nextSlot;
            const isLast = slot === props.pool?.lastUsedSlot;
            const isEnv = entry.source === 'environment';
            const details = [entry.maskedKey, entry.url ? hostOf(entry.url) : '', entry.model]
              .filter(Boolean)
              .join(' · ');
            const note = testNotes[entry.id];
            return (
              <div key={entry.id} className="space-y-1 py-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{entry.label}</span>
                      {isNext && <span className={`${badgeCls} bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300`}>Next</span>}
                      {isLast && <span className={`${badgeCls} bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300`}>Last used</span>}
                      {isEnv && <span className={`${badgeCls} bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300`}>Env</span>}
                    </div>
                    <div className="break-all font-mono text-[11px] text-slate-500 dark:text-slate-400">{details}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {props.meta.id === 'mcp' && (
                      <button
                        type="button"
                        disabled={testingId === entry.id}
                        onClick={() => handleTestMcp(entry)}
                        className="min-h-[30px] rounded-lg border border-slate-200 dark:border-[#252A41] px-2.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-slate-50 dark:hover:bg-[#1E2238] disabled:opacity-45 whitespace-nowrap"
                      >
                        {testingId === entry.id ? 'Testing...' : 'Test'}
                      </button>
                    )}
                    {!isEnv && (
                      <>
                        <button
                          type="button"
                          onClick={() => props.onEdit(entry)}
                          className="min-h-[30px] rounded-lg border border-slate-200 dark:border-[#252A41] px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2238] whitespace-nowrap"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onDelete(entry)}
                          className="min-h-[30px] rounded-lg border border-red-200 dark:border-red-900/50 px-2.5 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {note && (
                  <p className={`text-[11px] tabular-nums ${note.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400'}`}>
                    {note.text}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {props.editorDraft && (
        <RenderProviderEntryForm
          key={props.editorDraft.id ?? 'new'}
          meta={props.meta}
          initial={props.editorDraft}
          isSaving={props.isSaving}
          onSubmit={props.onSave}
          onCancel={props.onCancel}
        />
      )}
    </div>
  );
}

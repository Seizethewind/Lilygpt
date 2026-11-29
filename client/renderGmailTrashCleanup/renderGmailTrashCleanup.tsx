import { useState } from 'react';
import type {
  GmailMessagePreview,
  WorkspaceConfirmRequest,
} from '../agentTypes/agentTypes.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';

type TrashAgePreset = '30d' | '14d' | '7d' | 'all';

const AGE_PRESETS: Array<{ id: TrashAgePreset; label: string; query: string }> = [
  { id: '30d', label: '30d+', query: 'older_than:30d' },
  { id: '14d', label: '14d+', query: 'older_than:14d' },
  { id: '7d', label: '7d+', query: 'older_than:7d' },
  { id: 'all', label: 'All Trash', query: '' },
];

export function RenderGmailTrashCleanup(props: {
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotifyResult: (kind: 'Complete' | 'Failed', title: string, detail: string) => void;
}) {
  const [agePreset, setAgePreset] = useState<TrashAgePreset>('30d');
  const [customFilter, setCustomFilter] = useState('');
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [previews, setPreviews] = useState<GmailMessagePreview[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const activePreset = AGE_PRESETS.find((item) => item.id === agePreset) ?? AGE_PRESETS[0];

  const handleScanTrash = async () => {
    const token = props.getAccessToken();
    if (!token) return;
    setBusy(true);
    setStatusNote(null);
    const query = ['in:trash', activePreset.query, customFilter.trim()].filter(Boolean).join(' ');
    try {
      const res = await runGoogleGmailAction({
        mode: 'scan',
        token,
        categories: [],
        customFilter: query,
        maxIds: 1000,
      });
      const ids = res.matchedIds ?? [];
      setMatchedIds(ids);
      setPreviews(res.previews ?? []);
      setStatusNote(ids.length === 0 ? 'No matching messages in Trash.' : `${ids.length} matched in Trash`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Trash scan failed.';
      if (msg === 'GOOGLE_TOKEN_EXPIRED') props.invalidateToken();
      setStatusNote(msg);
    } finally {
      setBusy(false);
    }
  };

  const confirmPermanentDelete = () => {
    const deselected = new Set(previews.filter((p) => !p.selected).map((p) => p.id));
    const targetIds = matchedIds.filter((id) => !deselected.has(id));
    if (targetIds.length === 0) return;

    props.onRequestConfirm({
      title: `Permanently delete ${targetIds.length} Trash email(s)?`,
      summary: 'Irreversible action: these Gmail Trash messages will be permanently erased and cannot be recovered.',
      details: previews.filter((p) => p.selected).slice(0, 6).map((p) => `${p.sender} — ${p.subject}`),
      confirmLabel: 'Delete Forever',
      danger: true,
      onConfirm: async () => {
        const token = props.getAccessToken();
        if (!token) return;
        const res = await runGoogleGmailAction({ mode: 'deletePermanent', token, messageIds: targetIds });
        const count = res.deletedCount ?? targetIds.length;
        setMatchedIds([]);
        setPreviews([]);
        setStatusNote(`Permanently deleted ${count} message(s) from Trash`);
        props.onNotifyResult('Complete', 'Gmail Trash Cleanup', `Permanently deleted ${count} old Trash message(s).`);
      },
    });
  };

  const selectedCount = matchedIds.length - previews.filter((p) => !p.selected).length;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {AGE_PRESETS.map((preset) => {
          const active = agePreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setAgePreset(preset.id)}
              className={`min-h-[38px] rounded-xl border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] text-slate-600 dark:text-slate-300'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={customFilter}
          onChange={(e) => setCustomFilter(e.target.value)}
          placeholder="Optional Trash filter (e.g. from:noreply)"
          className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        />
        <button
          type="button"
          disabled={busy}
          onClick={handleScanTrash}
          className="min-h-[40px] rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {busy ? 'Scanning' : 'Scan'}
        </button>
      </div>

      {statusNote && (
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">{statusNote}</p>
      )}

      {matchedIds.length > 0 && (
        <div className="space-y-2">
          <div className="max-h-56 divide-y divide-slate-100 dark:divide-[#252A41] overflow-auto rounded-xl border border-slate-200 dark:border-[#252A41]">
            {previews.map((item) => (
              <label key={item.id} className="flex items-start gap-2.5 p-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-[#181B2C]/60">
                <input
                  type="checkbox"
                  checked={item.selected}
                  onChange={() =>
                    setPreviews((prev) => prev.map((p) => (p.id === item.id ? { ...p, selected: !p.selected } : p)))
                  }
                  className="mt-0.5 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-900 dark:text-slate-100">{item.subject}</div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{item.sender}</div>
                </div>
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={busy || selectedCount === 0}
            onClick={confirmPermanentDelete}
            className="w-full min-h-[42px] rounded-xl bg-red-600 px-4 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50 tabular-nums whitespace-nowrap"
          >
            Delete Forever ({selectedCount})
          </button>
        </div>
      )}
    </div>
  );
}

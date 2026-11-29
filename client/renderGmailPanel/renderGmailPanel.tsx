import { useState } from 'react';
import type {
  GmailCleanupCategory,
  GmailMessagePreview,
  GoogleAccountState,
  WorkspaceConfirmRequest,
} from '../agentTypes/agentTypes.ts';
import { runGoogleGmailAction } from '../googleGmailService/googleGmailService.ts';
import { RenderGmailComposeCard } from '../renderGmailComposeCard/renderGmailComposeCard.tsx';
import { RenderGmailTrashCleanup } from '../renderGmailTrashCleanup/renderGmailTrashCleanup.tsx';
import { RenderGoogleSignInButton } from '../renderGoogleSignInButton/renderGoogleSignInButton.tsx';

const CATEGORIES: Array<{ id: GmailCleanupCategory; label: string }> = [
  { id: 'promotions', label: 'Promotions' },
  { id: 'old30d', label: 'Old 30d+' },
  { id: 'spam', label: 'Spam' },
  { id: 'socialUpdates', label: 'Social' },
];

export function RenderGmailPanel(props: {
  account: GoogleAccountState;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  onGoogleSignIn: () => Promise<string | null>;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  onNotifyResult: (kind: 'Complete' | 'Failed', title: string, detail: string) => void;
}) {
  const [mode, setMode] = useState<'cleanup' | 'trash' | 'compose'>('cleanup');
  const [categories, setCategories] = useState<GmailCleanupCategory[]>(['promotions', 'old30d', 'spam', 'socialUpdates']);
  const [customFilter, setCustomFilter] = useState('');
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [previews, setPreviews] = useState<GmailMessagePreview[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const handleScan = async () => {
    const token = props.getAccessToken();
    if (!token || categories.length === 0) return;
    setBusy(true);
    setStatusNote(null);
    try {
      const res = await runGoogleGmailAction({ mode: 'scan', token, categories, customFilter, maxIds: 1000 });
      setMatchedIds(res.matchedIds ?? []);
      setPreviews(res.previews ?? []);
      setStatusNote(`${(res.matchedIds ?? []).length} matched`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scan failed.';
      if (msg === 'GOOGLE_TOKEN_EXPIRED') props.invalidateToken();
      setStatusNote(msg);
    } finally {
      setBusy(false);
    }
  };

  const confirmTrash = () => {
    const deselected = new Set(previews.filter((p) => !p.selected).map((p) => p.id));
    const targetIds = matchedIds.filter((id) => !deselected.has(id));
    if (targetIds.length === 0) return;
    props.onRequestConfirm({
      title: `Move ${targetIds.length} emails to Trash?`,
      summary: 'Matched promotions, spam, and old messages will move to Gmail Trash (30-day recovery).',
      details: previews.filter((p) => p.selected).slice(0, 6).map((p) => `${p.sender} — ${p.subject}`),
      confirmLabel: 'Trash',
      danger: true,
      onConfirm: async () => {
        const token = props.getAccessToken();
        if (!token) return;
        const res = await runGoogleGmailAction({ mode: 'trash', token, messageIds: targetIds });
        const count = res.trashedCount ?? targetIds.length;
        setMatchedIds([]);
        setPreviews([]);
        setStatusNote(`Moved ${count} to Trash`);
        props.onNotifyResult('Complete', 'Gmail Cleanup', `Moved ${count} promotional/old messages to Trash.`);
      },
    });
  };

  if (!props.account.hasToken) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Gmail</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Cleanup & compose</p>
        </div>
        <RenderGoogleSignInButton
          disabled={props.account.isSigningIn}
          label={props.account.isSignedIn ? 'Reconnect Google' : 'Sign in with Google'}
          onClick={() => { props.onGoogleSignIn(); }}
        />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-[#252A41] pb-3">
        <span className="text-sm font-semibold text-slate-900 dark:text-white">Gmail</span>
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-100 dark:bg-[#0D0F1A] p-0.5">
          {([{ id: 'cleanup', label: 'Inbox' }, { id: 'trash', label: 'Old Trash' }, { id: 'compose', label: 'Compose' }] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                mode === tab.id
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E2238] dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'cleanup' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {CATEGORIES.map((cat) => {
              const active = categories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategories((prev) => (prev.includes(cat.id) ? prev.filter((item) => item !== cat.id) : [...prev, cat.id]))}
                  className={`min-h-[38px] rounded-xl border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={customFilter}
              onChange={(e) => setCustomFilter(e.target.value)}
              placeholder="Filter (optional, e.g. from:promo)"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={busy || categories.length === 0}
              onClick={handleScan}
              className="min-h-[40px] rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {busy ? 'Scanning' : 'Scan'}
            </button>
          </div>
          {statusNote && <p className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">{statusNote}</p>}
          {matchedIds.length > 0 && (
            <div className="space-y-2">
              <div className="max-h-56 divide-y divide-slate-100 dark:divide-[#252A41] overflow-auto rounded-xl border border-slate-200 dark:border-[#252A41]">
                {previews.map((item) => (
                  <label key={item.id} className="flex items-start gap-2.5 p-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-[#181B2C]/60">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={() => setPreviews((prev) => prev.map((p) => (p.id === item.id ? { ...p, selected: !p.selected } : p)))}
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
                disabled={busy}
                onClick={confirmTrash}
                className="w-full min-h-[42px] rounded-xl bg-red-600 px-4 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                Trash ({matchedIds.length})
              </button>
            </div>
          )}
        </div>
      ) : mode === 'trash' ? (
        <RenderGmailTrashCleanup
          getAccessToken={props.getAccessToken} invalidateToken={props.invalidateToken}
          onRequestConfirm={props.onRequestConfirm} onNotifyResult={props.onNotifyResult}
        />
      ) : (
        <RenderGmailComposeCard
          account={props.account} getAccessToken={props.getAccessToken} invalidateToken={props.invalidateToken}
          onRequestConfirm={props.onRequestConfirm} onNotifyResult={props.onNotifyResult}
        />
      )}
    </div>
  );
}

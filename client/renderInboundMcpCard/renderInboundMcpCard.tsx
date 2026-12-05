import { useCallback, useEffect, useState } from 'react';
import type { WorkspaceConfirmRequest } from '../agentTypes/agentTypes.ts';
import {
  clearInboundMcpSecret,
  fetchInboundMcpStatus,
  type InboundMcpStatus,
  saveInboundMcpSecret,
} from '../mcpClientService/mcpClientService.ts';

const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export function RenderInboundMcpCard(props: {
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
}) {
  const [status, setStatus] = useState<InboundMcpStatus | null>(null);
  const [customToken, setCustomToken] = useState('');
  const cleanCustomToken = customToken.replace(INVISIBLE_CHARS_RE, '').trim();
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [oneTimeSecret, setOneTimeSecret] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const mcpEndpoint = typeof window !== 'undefined' ? `${window.location.origin}/mcp` : '/mcp';

  const load = useCallback(async () => {
    try {
      setStatus(await fetchInboundMcpStatus());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Lilygpt MCP server status.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(`Copied ${label}.`);
    } catch {
      setError(`Could not copy ${label} automatically.`);
    }
  };

  const handleGenerate = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saveInboundMcpSecret({ generate: true });
      setStatus(res.status);
      setOneTimeSecret(res.generatedToken ?? null);
      setShowCustomForm(false);
      setNotice('Generated new MCP secret. Copy it once below for external projects.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate MCP secret.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy || cleanCustomToken.length < 16) return;
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saveInboundMcpSecret({ token: cleanCustomToken });
      setStatus(res.status);
      setCustomToken('');
      setShowCustomForm(false);
      setOneTimeSecret(null);
      setNotice('Saved custom MCP_AUTH_TOKEN on the server.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save custom MCP token.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleClear = () => {
    props.onRequestConfirm({
      title: 'Clear stored Lilygpt MCP secret?',
      summary: 'External projects using the KV secret will receive 401/503 unless MCP_AUTH_TOKEN is set in Worker secrets.',
      details: status ? [`Bearer secret: ${status.maskedToken}`, `Source: ${status.source}`] : [],
      confirmLabel: 'Clear secret',
      danger: true,
      onConfirm: async () => {
        setStatus(await clearInboundMcpSecret());
        setOneTimeSecret(null);
        setNotice('Cleared stored MCP secret.');
      },
    });
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50/60 dark:bg-[#0D0F1A]/60 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Lilygpt MCP Endpoint</span>
          <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">Share safe tools with external projects</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" disabled={isBusy} onClick={handleGenerate} className="min-h-[32px] rounded-lg bg-indigo-600 px-3 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-45 whitespace-nowrap">
            {status?.configured ? 'Rotate secret' : 'Generate secret'}
          </button>
          <button type="button" onClick={() => setShowCustomForm((v) => !v)} className="min-h-[32px] rounded-lg border border-slate-200 dark:border-[#252A41] px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2238] whitespace-nowrap">
            {showCustomForm ? 'Close' : 'Set token'}
          </button>
          {status?.source === 'stored' && (
            <button type="button" onClick={handleClear} className="min-h-[32px] rounded-lg border border-red-200 dark:border-red-900/50 px-2.5 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap">
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] px-2.5 py-1.5 text-xs">
        <span className="truncate font-mono text-[11px] text-slate-800 dark:text-slate-200">{mcpEndpoint}</span>
        <button type="button" onClick={() => copyText(mcpEndpoint, 'MCP URL')} className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0">
          Copy URL
        </button>
      </div>

      {status && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <span>
            Bearer secret: <strong className="font-mono text-slate-900 dark:text-slate-100">{status.maskedToken}</strong>
            {status.source !== 'none' ? ` · ${status.source === 'stored' ? 'KV secret' : 'Worker env'}` : ''}
          </span>
          <span>
            Memory/history scope: {status.hasOwnerUid ? 'Linked' : 'Unset'}
          </span>
        </div>
      )}

      {oneTimeSecret && (
        <div className="space-y-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/20 p-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-emerald-800 dark:text-emerald-300">Copy secret now (shown once)</span>
            <button type="button" onClick={() => setOneTimeSecret(null)} className="text-[11px] text-slate-500 hover:underline">
              Dismiss
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <code className="break-all font-mono text-[11px] text-slate-900 dark:text-slate-100">{oneTimeSecret}</code>
            <button
              type="button"
              onClick={() => copyText(oneTimeSecret, 'MCP Bearer secret')}
              className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              Copy
            </button>
          </div>
        </div>
      )}

      {showCustomForm && (
        <form onSubmit={handleSaveCustom} className="flex flex-wrap items-center gap-2 pt-1">
          <input
            type="password"
            value={customToken}
            onChange={(e) => setCustomToken(e.target.value)}
            placeholder="Enter custom MCP_AUTH_TOKEN (min 16 chars)"
            autoComplete="off"
            className="min-w-[200px] flex-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-white dark:bg-[#0D0F1A] px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isBusy || cleanCustomToken.length < 16}
            className="min-h-[34px] rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-45 whitespace-nowrap"
          >
            Save token
          </button>
        </form>
      )}

      {error && <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{error}</p>}
      {notice && <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">{notice}</p>}

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Exposed read-only tools: <span className="font-mono">lilygpt_status</span>, <span className="font-mono">lilygpt_math</span>, <span className="font-mono">lilygpt_fetch_webpage</span>, <span className="font-mono">lilygpt_weather</span>, <span className="font-mono">lilygpt_telegram_status</span>, <span className="font-mono">lilygpt_memory_recall</span>, <span className="font-mono">lilygpt_history_summary</span>.
      </p>
    </div>
  );
}

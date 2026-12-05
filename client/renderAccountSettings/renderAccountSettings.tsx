import { useRef } from 'react';
import type { GoogleAccountState, StorageVaultStats } from '../agentTypes/agentTypes.ts';
import { formatByteSize } from '../formatByteSize/formatByteSize.ts';
import { RenderGoogleSignInButton } from '../renderGoogleSignInButton/renderGoogleSignInButton.tsx';

export function RenderAccountSettings(props: {
  account: GoogleAccountState;
  vaultStats: StorageVaultStats;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onToggleAlerts: (enabled: boolean) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}) {
  const importRef = useRef<HTMLInputElement | null>(null);
  const storageLabel = props.vaultStats.backend === 'opfs' ? 'OPFS' : 'IndexedDB';

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true">
              <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M12 11a4 4 0 100-8 4 4 0 000 8z" />
            </svg>
            <span className="text-sm font-semibold text-slate-900 dark:text-white">Account</span>
          </div>
          {props.account.isSignedIn && (
            <button
              type="button"
              onClick={props.onGoogleSignOut}
              className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
            >
              Sign out
            </button>
          )}
        </div>

        {!props.account.isSignedIn || !props.account.hasToken ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {props.account.isSignedIn
                ? `${props.account.userEmail ?? 'Connected'} · Reconnect`
                : 'Drive & Gmail'}
            </span>
            <RenderGoogleSignInButton
              disabled={props.account.isSigningIn}
              label={props.account.isSignedIn ? 'Reconnect Google' : 'Sign in with Google'}
              onClick={props.onGoogleSignIn}
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#252A41]">
            <div className="flex items-center justify-between gap-3 pb-3 text-xs">
              <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                {props.account.userEmail}
              </span>
              <span className="font-medium text-emerald-700 dark:text-emerald-300 shrink-0">
                Connected
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-3">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Gmail Alerts (Complete / Failed / Notice)
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={props.account.alertsEnabled}
                onClick={() => props.onToggleAlerts(!props.account.alertsEnabled)}
                className={`min-h-[36px] min-w-[64px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  props.account.alertsEnabled
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] text-slate-600 dark:text-slate-300'
                }`}
              >
                {props.account.alertsEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        )}

        {props.account.error && (
          <p className="text-xs text-red-600 dark:text-red-400">{props.account.error}</p>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true">
              <ellipse cx="12" cy="5" rx="9" ry="3" />
              <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3 M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
            </svg>
            <span className="text-sm font-semibold text-slate-900 dark:text-white">Storage</span>
          </div>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            {storageLabel} · {formatByteSize(props.vaultStats.usedBytes)}
          </span>
        </div>

        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              props.onImportBackup(file);
              e.target.value = '';
            }
          }}
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={props.onExportBackup}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </svg>
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#16192A] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2238] whitespace-nowrap shrink-0"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
            </svg>
            <span>Import</span>
          </button>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import type { GoogleAccountState } from '../agentTypes/agentTypes.ts';
import { RenderGoogleSignInButton } from '../renderGoogleSignInButton/renderGoogleSignInButton.tsx';

export function RenderAuthGate(props: {
  account: GoogleAccountState;
  isSyncingProfile: boolean;
  onAuthenticate: (params: { mode: 'signup' | 'signin'; username?: string; gmail?: string; gender?: string }) => void;
  onSubmitFallbackDob: (dob: string) => void;
  onSignOut: () => void;
}) {
  const [mode, setMode] = useState<'signup' | 'signin'>(props.account.ageVerified13Plus ? 'signin' : 'signup');
  const [username, setUsername] = useState('');
  const [gmail, setGmail] = useState('');
  const [gender, setGender] = useState('');
  const [fallbackDob, setFallbackDob] = useState('');

  const isReconnectOnly = props.account.isSignedIn && props.account.ageVerified13Plus && !props.account.hasToken;
  const inputCls = 'w-full rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100';

  if (props.account.underAgeBlocked) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8FAFC] dark:bg-[#09090F] p-4 figma-canvas-glow">
        <div className="w-full max-w-md rounded-2xl border border-red-200 dark:border-red-900/60 bg-white/95 dark:bg-[#11131F]/95 p-6 text-center space-y-3 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
              <circle cx="12" cy="12" r="10" /><path d="M4.93 4.93l14.14 14.14" />
            </svg>
          </div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-white">Access Restricted</h1>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Users under 13 cannot access Lilygpt. No account or personal data has been saved.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F8FAFC] dark:bg-[#09090F] p-4 figma-canvas-glow">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#252A41] bg-white/95 dark:bg-[#11131F]/95 p-6 space-y-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/20">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
              <path d="M12 3l2.2 5.3L19.5 10l-5.3 2.2L12 17.5l-2.2-5.3L4.5 10l5.3-2.2z" />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">Lilygpt</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Gmail & Drive Auth · Ages 13+</p>
          </div>
        </div>

        {props.account.needsFallbackDob ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] p-3 text-xs text-slate-700 dark:text-slate-200">
              Google did not share your birth year for <span className="font-semibold">{props.account.userEmail}</span>. Confirm your birth date once to verify 13+ eligibility (never saved).
            </div>
            <div className="space-y-1.5">
              <label htmlFor="auth-fallback-dob" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Birth date (13+ required)</label>
              <input id="auth-fallback-dob" type="date" value={fallbackDob} onChange={(e) => setFallbackDob(e.target.value)} max={new Date().toISOString().slice(0, 10)} className={inputCls} />
            </div>
            {props.account.error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{props.account.error}</p>}
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={props.onSignOut} className="min-h-[44px] rounded-xl border border-slate-200 dark:border-[#252A41] px-4 text-xs font-medium text-slate-600 dark:text-slate-300">Cancel</button>
              <button type="button" disabled={props.isSyncingProfile} onClick={() => props.onSubmitFallbackDob(fallbackDob)} className="min-h-[44px] rounded-xl bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                {props.isSyncingProfile ? 'Verifying...' : 'Verify 13+'}
              </button>
            </div>
          </div>
        ) : isReconnectOnly ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-50 dark:bg-[#0D0F1A] p-3 text-xs text-slate-700 dark:text-slate-200">
              Signed in as <span className="font-semibold">{props.account.userEmail}</span>. Reconnect Google to load Drive and Gmail for this session.
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={props.onSignOut} className="min-h-[44px] rounded-xl border border-slate-200 dark:border-[#252A41] px-4 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">Sign out</button>
              <RenderGoogleSignInButton disabled={props.account.isSigningIn || props.isSyncingProfile} label={props.isSyncingProfile ? 'Loading...' : 'Reconnect Google'} onClick={() => props.onAuthenticate({ mode: 'signin' })} />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-[#252A41] bg-slate-100 dark:bg-[#0D0F1A] p-1">
              {(['signup', 'signin'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMode(tab)}
                  className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${mode === tab ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E2238] dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  {tab === 'signup' ? 'Sign up' : 'Sign in'}
                </button>
              ))}
            </div>

            {mode === 'signup' && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="auth-username" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Username</label>
                  <input id="auth-username" type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Choose a username" className={inputCls} />
                </div>
                <div className="space-y-1">
                  <label htmlFor="auth-gmail" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Gmail</label>
                  <input id="auth-gmail" type="email" value={gmail} onChange={(e) => setGmail(e.target.value)} placeholder="you@gmail.com" className={inputCls} />
                </div>
                <div className="space-y-1">
                  <label htmlFor="auth-gender" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Gender</label>
                  <select id="auth-gender" value={gender} onChange={(e) => setGender(e.target.value)} className={inputCls}>
                    <option value="">Select gender</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Non-binary">Non-binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
              </div>
            )}

            {props.account.error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{props.account.error}</p>}

            <div className="flex justify-center pt-1">
              <RenderGoogleSignInButton
                disabled={props.account.isSigningIn || props.isSyncingProfile}
                label={props.isSyncingProfile ? 'Syncing...' : mode === 'signup' ? 'Sign up with Google' : 'Sign in with Google'}
                onClick={() => props.onAuthenticate(mode === 'signup' ? { mode, username, gmail, gender } : { mode })}
              />
            </div>

            <p className="text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Age is checked from your Google account (13+ required). Only your workspace progress is saved—never your personal data.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

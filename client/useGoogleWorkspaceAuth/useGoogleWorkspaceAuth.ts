import { useEffect, useState } from 'react';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { GoogleAccountState } from '../agentTypes/agentTypes.ts';
import { checkAndRecordEmailHash } from '../emailRegistrationGuard/emailRegistrationGuard.ts';
import { manageLocalAccountPrefs } from '../localAccountPrefs/localAccountPrefs.ts';
import { validateGoogleRegistration } from '../validateGoogleRegistration/validateGoogleRegistration.ts';
import { verifyMinimumAge } from '../verifyMinimumAge/verifyMinimumAge.ts';

const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/user.birthday.read',
];
const auth = getAuth(getApps().length > 0 ? getApp() : initializeApp(firebaseConfig));

let isSigningInFlag = false;
let cachedAccessToken: string | null = null;
let pendingSignupEmail: string | null = null;

function createGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters(loginHint ? { prompt: 'select_account', login_hint: loginHint } : { prompt: 'select_account' });
  for (const scope of SCOPES) provider.addScope(scope);
  return provider;
}

export function useGoogleWorkspaceAuth() {
  const initial = manageLocalAccountPrefs({ mode: 'read' });
  const [account, setAccount] = useState<GoogleAccountState>(() => ({
    isSignedIn: false, isSigningIn: false, userEmail: null, displayName: null, hasToken: false,
    alertsEnabled: initial.alertsEnabled, ageVerified13Plus: initial.ageVerified13Plus,
    underAgeBlocked: false, needsFallbackDob: false, error: null,
  }));

  useEffect(() => {
    return onAuthStateChanged(auth, (user: User | null) => {
      const local = manageLocalAccountPrefs({ mode: 'read' });
      if (user) {
        if (!cachedAccessToken && !isSigningInFlag) cachedAccessToken = null;
        setAccount((prev) => ({
          ...prev, isSignedIn: true, userEmail: user.email, displayName: prev.displayName ?? user.displayName,
          hasToken: Boolean(cachedAccessToken), ageVerified13Plus: prev.ageVerified13Plus || local.ageVerified13Plus,
        }));
      } else {
        cachedAccessToken = null;
        setAccount((prev) => ({ ...prev, isSignedIn: false, userEmail: null, hasToken: false }));
      }
    });
  }, []);

  const signInPopup = async (loginHint?: string): Promise<{ token: string; user: User } | null> => {
    isSigningInFlag = true;
    setAccount((prev) => ({ ...prev, isSigningIn: true, error: null }));
    try {
      const result = await signInWithPopup(auth, createGoogleProvider(loginHint));
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) throw new Error('Could not obtain Google access token.');
      cachedAccessToken = credential.accessToken;
      setAccount((prev) => ({
        ...prev, isSignedIn: true, isSigningIn: false, userEmail: result.user.email,
        displayName: prev.displayName ?? result.user.displayName, hasToken: true, error: null,
      }));
      return { token: cachedAccessToken, user: result.user };
    } catch (err) {
      setAccount((prev) => ({ ...prev, isSigningIn: false, error: err instanceof Error ? err.message : 'Google sign-in failed.' }));
      return null;
    } finally {
      isSigningInFlag = false;
    }
  };

  const lockUnderAge = async (reason?: string): Promise<null> => {
    cachedAccessToken = null;
    pendingSignupEmail = null;
    manageLocalAccountPrefs({ mode: 'writeAgeVerified', verified: false });
    await signOut(auth).catch(() => {});
    setAccount((prev) => ({
      ...prev, isSignedIn: false, userEmail: null, displayName: null, hasToken: false,
      ageVerified13Plus: false, needsFallbackDob: false, underAgeBlocked: true,
      error: reason ?? 'Users under 13 cannot access Lilygpt.',
    }));
    return null;
  };

  const authenticateWithGoogle = async (params: {
    mode: 'signup' | 'signin';
    username?: string;
    gmail?: string;
    gender?: string;
    checkDriveAlreadyRegistered?: (token: string) => Promise<boolean>;
  }): Promise<{ token: string; mode: 'signup' | 'signin' } | null> => {
    let cleanUser = '';
    let cleanGmail = '';
    if (params.mode === 'signup') {
      const pre = await validateGoogleRegistration({
        mode: 'precheck', username: params.username, gmail: params.gmail, gender: params.gender,
      });
      if (pre.status === 'error') {
        setAccount((prev) => ({ ...prev, error: pre.message }));
        return null;
      }
      if (pre.status === 'ok') {
        cleanUser = pre.cleanUser ?? '';
        cleanGmail = pre.cleanGmail ?? '';
      }
    }

    const res = await signInPopup(cleanGmail || undefined);
    if (!res) return null;
    const actualEmail = (res.user.email ?? '').trim().toLowerCase();
    const post = await validateGoogleRegistration({
      mode: 'postPopup', authMode: params.mode, expectedGmail: cleanGmail, actualEmail,
      token: res.token, alreadyVerified13Plus: account.ageVerified13Plus,
      checkDriveAlreadyRegistered: params.checkDriveAlreadyRegistered,
    });

    if (post.status === 'under_age') return lockUnderAge(post.message);
    if (post.status === 'error') {
      if (post.signOutRequired) {
        cachedAccessToken = null;
        await signOut(auth).catch(() => {});
      }
      setAccount((prev) => ({
        ...prev, isSignedIn: !post.signOutRequired && prev.isSignedIn,
        hasToken: !post.signOutRequired && prev.hasToken, error: post.message,
      }));
      return null;
    }
    if (post.status === 'needs_fallback_dob') {
      pendingSignupEmail = params.mode === 'signup' ? actualEmail : null;
      setAccount((prev) => ({ ...prev, displayName: cleanUser || res.user.displayName, needsFallbackDob: true, ageVerified13Plus: false, error: null }));
      return null;
    }

    manageLocalAccountPrefs({ mode: 'writeAgeVerified', verified: true });
    if (actualEmail) await checkAndRecordEmailHash({ mode: 'record', email: actualEmail });
    pendingSignupEmail = null;
    setAccount((prev) => ({ ...prev, displayName: cleanUser || res.user.displayName, ageVerified13Plus: true, needsFallbackDob: false, underAgeBlocked: false, error: null }));
    return { token: res.token, mode: params.mode };
  };

  const submitFallbackDob = async (dob: string): Promise<{ token: string; mode: 'signup' | 'signin' } | null> => {
    const check = verifyMinimumAge(dob, 13);
    if (!check.valid) {
      setAccount((prev) => ({ ...prev, error: check.reason ?? 'Enter a valid birth date.' }));
      return null;
    }
    if (!check.allowed) return lockUnderAge(check.reason);

    const wasSignup = Boolean(pendingSignupEmail);
    const emailToRecord = pendingSignupEmail ?? account.userEmail?.trim().toLowerCase() ?? '';
    pendingSignupEmail = null;
    manageLocalAccountPrefs({ mode: 'writeAgeVerified', verified: true });
    if (emailToRecord) await checkAndRecordEmailHash({ mode: 'record', email: emailToRecord });
    setAccount((prev) => ({ ...prev, ageVerified13Plus: true, needsFallbackDob: false, underAgeBlocked: false, error: null }));
    return cachedAccessToken ? { token: cachedAccessToken, mode: wasSignup ? 'signup' : 'signin' } : null;
  };

  const signOutGoogle = async (): Promise<void> => {
    cachedAccessToken = null;
    pendingSignupEmail = null;
    manageLocalAccountPrefs({ mode: 'writeAgeVerified', verified: false });
    await signOut(auth);
    setAccount((prev) => ({ ...prev, isSignedIn: false, userEmail: null, displayName: null, hasToken: false, ageVerified13Plus: false, needsFallbackDob: false, error: null }));
  };

  return {
    account,
    signIn: async (): Promise<string | null> => (await signInPopup())?.token ?? null,
    authenticateWithGoogle,
    submitFallbackDob,
    signOutGoogle,
    getAccessToken: () => cachedAccessToken,
    invalidateToken: () => { cachedAccessToken = null; setAccount((prev) => ({ ...prev, hasToken: false })); },
    setAlertsEnabled: (enabled: boolean) => {
      manageLocalAccountPrefs({ mode: 'writeAlerts', enabled });
      setAccount((prev) => ({ ...prev, alertsEnabled: enabled }));
    },
  };
}

import type { VerifierProviderMode } from '../agentTypes/agentTypes.ts';

const ALERTS_PREF_KEY = 'lilyai.gmail.alerts.v1';
const AGE_VERIFIED_KEY = 'lilyai.age13.v1';
const VERIFIER_MODE_KEY = 'lilygpt.verifier.mode.v1';
const MAX_RETRIES_KEY = 'lilygpt.verifier.retries.v1';

function parseVerifierMode(raw: string | null): VerifierProviderMode {
  return raw === 'gemini' || raw === 'router' ? raw : 'auto';
}

function parseMaxRetries(raw: string | null): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 10;
  return Math.min(10, Math.max(1, Math.round(num)));
}

export function manageLocalAccountPrefs(
  op:
    | { mode: 'read' }
    | { mode: 'writeAlerts'; enabled: boolean }
    | { mode: 'writeAgeVerified'; verified: boolean }
    | { mode: 'writeVerifierMode'; provider: VerifierProviderMode }
    | { mode: 'writeMaxRetries'; retries: number }
): {
  alertsEnabled: boolean;
  ageVerified13Plus: boolean;
  verifierMode: VerifierProviderMode;
  maxVerificationRetries: number;
} {
  try {
    if (op.mode === 'writeAlerts') {
      window.localStorage.setItem(ALERTS_PREF_KEY, String(op.enabled));
    } else if (op.mode === 'writeAgeVerified') {
      if (op.verified) window.localStorage.setItem(AGE_VERIFIED_KEY, 'true');
      else window.localStorage.removeItem(AGE_VERIFIED_KEY);
    } else if (op.mode === 'writeVerifierMode') {
      window.localStorage.setItem(VERIFIER_MODE_KEY, op.provider);
    } else if (op.mode === 'writeMaxRetries') {
      const clamped = Math.min(10, Math.max(1, Math.round(op.retries)));
      window.localStorage.setItem(MAX_RETRIES_KEY, String(clamped));
    }
    return {
      alertsEnabled: window.localStorage.getItem(ALERTS_PREF_KEY) === 'true',
      ageVerified13Plus: window.localStorage.getItem(AGE_VERIFIED_KEY) === 'true',
      verifierMode: parseVerifierMode(window.localStorage.getItem(VERIFIER_MODE_KEY)),
      maxVerificationRetries: parseMaxRetries(window.localStorage.getItem(MAX_RETRIES_KEY)),
    };
  } catch {
    return {
      alertsEnabled: false,
      ageVerified13Plus: false,
      verifierMode: 'auto',
      maxVerificationRetries: 10,
    };
  }
}

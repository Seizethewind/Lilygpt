import { checkAndRecordEmailHash } from '../emailRegistrationGuard/emailRegistrationGuard.ts';
import { fetchGoogleBirthdayAge } from '../fetchGoogleBirthdayAge/fetchGoogleBirthdayAge.ts';

export async function validateGoogleRegistration(
  op:
    | { mode: 'precheck'; username?: string; gmail?: string; gender?: string }
    | {
        mode: 'postPopup';
        authMode: 'signup' | 'signin';
        expectedGmail: string;
        actualEmail: string;
        token: string;
        alreadyVerified13Plus: boolean;
        checkDriveAlreadyRegistered?: (token: string) => Promise<boolean>;
      }
): Promise<
  | { status: 'ok'; cleanUser?: string; cleanGmail?: string }
  | { status: 'error'; message: string; signOutRequired?: boolean }
  | { status: 'under_age'; message: string }
  | { status: 'needs_fallback_dob' }
> {
  if (op.mode === 'precheck') {
    const cleanUser = op.username?.trim() ?? '';
    const cleanGmail = op.gmail?.trim().toLowerCase() ?? '';
    if (!cleanUser) return { status: 'error', message: 'Username is required.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanGmail)) {
      return { status: 'error', message: 'Enter a valid Gmail address.' };
    }
    if (!op.gender?.trim()) return { status: 'error', message: 'Select a gender option.' };
    if (await checkAndRecordEmailHash({ mode: 'exists', email: cleanGmail })) {
      return {
        status: 'error',
        message: 'This email is already registered. Use Sign in to load your progress.',
      };
    }
    return { status: 'ok', cleanUser, cleanGmail };
  }

  if (op.authMode === 'signup' && op.expectedGmail && op.actualEmail !== op.expectedGmail) {
    return {
      status: 'error',
      message: 'Selected Google account does not match the entered Gmail.',
      signOutRequired: true,
    };
  }

  if (op.authMode === 'signup' && op.actualEmail) {
    const existsLocally = await checkAndRecordEmailHash({ mode: 'exists', email: op.actualEmail });
    const existsInDrive = op.checkDriveAlreadyRegistered
      ? await op.checkDriveAlreadyRegistered(op.token)
      : false;
    if (existsLocally || existsInDrive) {
      await checkAndRecordEmailHash({ mode: 'record', email: op.actualEmail });
      return {
        status: 'error',
        message: 'This email is already registered. Use Sign in to load your progress.',
        signOutRequired: true,
      };
    }
  }

  const ageCheck = await fetchGoogleBirthdayAge(op.token);
  if (ageCheck.status === 'under_age') {
    return { status: 'under_age', message: 'Google account age is under 13. Access denied.' };
  }
  if (ageCheck.status === 'unavailable' && !op.alreadyVerified13Plus) {
    return { status: 'needs_fallback_dob' };
  }
  return { status: 'ok' };
}

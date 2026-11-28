import { getFirebaseIdToken } from '../getFirebaseIdToken/getFirebaseIdToken.ts';

/**
 * Builds the header that proves the user is signed in to Firebase.
 * Sent as `x-firebase-id-token` because `Authorization` is reserved for the Google OAuth access token.
 */
export async function buildFirebaseAuthHeaders(): Promise<Record<string, string>> {
  try {
    const token = await getFirebaseIdToken();
    return token ? { 'x-firebase-id-token': token } : {};
  } catch {
    return {};
  }
}

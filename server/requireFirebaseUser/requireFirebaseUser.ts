import type { Request, Response } from 'express';
import { verifyFirebaseIdToken } from '../verifyFirebaseIdToken/verifyFirebaseIdToken.ts';

/**
 * Verifies the Firebase ID token sent in the `x-firebase-id-token` header.
 * A separate header is used because `Authorization` already carries the Google OAuth
 * access token for Gmail/Drive tools on /api/agent/chat.
 * Responds 401 and returns null when the caller is not signed in.
 */
export async function requireFirebaseUser(
  req: Request,
  res: Response
): Promise<{ uid: string; email: string | null } | null> {
  const raw = req.headers['x-firebase-id-token'];
  const token = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  try {
    return await verifyFirebaseIdToken(token ? `Bearer ${token}` : undefined);
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unauthorized request.',
    });
    return null;
  }
}

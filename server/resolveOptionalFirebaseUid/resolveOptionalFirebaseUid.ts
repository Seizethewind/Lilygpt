import type { Request } from 'express';
import { verifyFirebaseIdToken } from '../verifyFirebaseIdToken/verifyFirebaseIdToken.ts';

/** Extracts and verifies a Firebase uid when an auth header is supplied; returns undefined otherwise. */
export async function resolveOptionalFirebaseUid(req: Request): Promise<string | undefined> {
  const alt = req.headers?.['x-firebase-id-token'];
  const rawAlt = Array.isArray(alt) ? alt[0] : alt;
  const authHeader =
    (typeof rawAlt === 'string' && rawAlt.trim() ? `Bearer ${rawAlt.trim()}` : undefined) ??
    (typeof req.headers?.authorization === 'string' ? req.headers.authorization : undefined);

  if (!authHeader) return undefined;
  try {
    const user = await verifyFirebaseIdToken(authHeader);
    return user.uid;
  } catch {
    return undefined;
  }
}

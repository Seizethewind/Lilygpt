import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

interface VerifiedUser {
  uid: string;
  email: string | null;
  expiresAt: number;
}

const tokenCache = new Map<string, VerifiedUser>();

function readFirebaseApiKey(): string {
  const apiKey = process.env.FIREBASE_API_KEY?.trim() || firebaseConfig.apiKey;
  if (!apiKey) throw new Error('Firebase configuration missing apiKey.');
  return apiKey;
}

async function hashIdToken(idToken: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(idToken));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readJwtCacheExpiryMs(idToken: string): number {
  const now = Date.now();
  const maxUntil = now + 300_000;
  try {
    const payloadPart = idToken.split('.')[1];
    if (!payloadPart) return now + 60_000;
    const padded = payloadPart.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payloadPart.length / 4) * 4, '=');
    const decoded = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof decoded.exp === 'number' && decoded.exp * 1000 > now + 15_000) {
      return Math.min(decoded.exp * 1000 - 10_000, maxUntil);
    }
  } catch {
    // Fallback to conservative 60s TTL if JWT payload cannot be decoded.
  }
  return now + 60_000;
}

export async function verifyFirebaseIdToken(
  authHeader: string | undefined
): Promise<{ uid: string; email: string | null }> {
  const match = authHeader?.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();
  if (!idToken) {
    throw new Error('Authentication required. Sign in to continue.');
  }

  const tokenHash = await hashIdToken(idToken);
  const cached = tokenCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    tokenCache.delete(tokenHash);
    tokenCache.set(tokenHash, cached);
    return { uid: cached.uid, email: cached.email };
  }
  if (cached) tokenCache.delete(tokenHash);

  const apiKey = readFirebaseApiKey();
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!response.ok) {
    throw new Error('Session expired or unauthorized. Please sign in again.');
  }

  const data = (await response.json()) as {
    users?: Array<{ localId?: string; email?: string; disabled?: boolean }>;
  };
  const user = data.users?.[0];
  if (!user?.localId || user.disabled) {
    throw new Error('Unauthorized account.');
  }

  if (tokenCache.size >= 250) {
    const oldestKey = tokenCache.keys().next().value;
    if (oldestKey) tokenCache.delete(oldestKey);
  }
  tokenCache.set(tokenHash, {
    uid: user.localId,
    email: user.email ?? null,
    expiresAt: readJwtCacheExpiryMs(idToken),
  });

  return { uid: user.localId, email: user.email ?? null };
}

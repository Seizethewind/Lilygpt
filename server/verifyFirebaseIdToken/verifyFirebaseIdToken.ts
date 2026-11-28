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

export async function verifyFirebaseIdToken(
  authHeader: string | undefined
): Promise<{ uid: string; email: string | null }> {
  const match = authHeader?.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();
  if (!idToken) {
    throw new Error('Authentication required. Sign in to manage server environment settings.');
  }

  const tokenHash = await hashIdToken(idToken);
  const cached = tokenCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return { uid: cached.uid, email: cached.email };
  }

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

  if (tokenCache.size >= 100) tokenCache.clear();
  tokenCache.set(tokenHash, {
    uid: user.localId,
    email: user.email ?? null,
    expiresAt: Date.now() + 60_000,
  });

  return { uid: user.localId, email: user.email ?? null };
}

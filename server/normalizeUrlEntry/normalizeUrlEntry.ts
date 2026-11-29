const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'ref_src',
]);

export interface NormalizedUrlInfo {
  normalizedUrl: string;
  displayUrl: string;
  domain: string;
}

export function normalizeUrlEntry(rawUrl: string): NormalizedUrlInfo | null {
  const trimmed = rawUrl.trim().replace(/[),.;]+$/, '');
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    parsed.hash = '';
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
        parsed.searchParams.delete(key);
      }
    }

    const domain = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    const search = parsed.searchParams.toString();
    const normalizedUrl = `${parsed.protocol}//${parsed.hostname.toLowerCase()}${parsed.port ? `:${parsed.port}` : ''}${cleanPath}${search ? `?${search}` : ''}`;

    return {
      normalizedUrl,
      displayUrl: parsed.toString(),
      domain,
    };
  } catch {
    return null;
  }
}

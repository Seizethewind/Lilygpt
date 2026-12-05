const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export function cleanRouterUrlInput(rawUrl: string): string {
  return rawUrl.replace(INVISIBLE_CHARS_RE, '').trim();
}

export function validateRouterUrl(rawUrl: string, envName = 'VERIFIER_ROUTER_URL'): URL {
  const cleaned = cleanRouterUrlInput(rawUrl);
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(`${envName} is not a valid URL.`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`${envName} must use http or https.`);
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isIpv6Private = host.includes(':') && (/^f[cd][0-9a-f]{2}:/i.test(host) || host.startsWith('fe80:'));
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    isIpv6Private
  ) {
    throw new Error(`${envName} cannot point to loopback or private network addresses.`);
  }

  const parts = host.split('.');
  if (parts.length === 4 && parts[0] === '172') {
    const second = Number(parts[1]);
    if (second >= 16 && second <= 31) {
      throw new Error(`${envName} cannot point to private 172.16.0.0/12 addresses.`);
    }
  }

  return parsed;
}

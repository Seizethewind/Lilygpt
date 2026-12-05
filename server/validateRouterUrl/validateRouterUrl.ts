const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export function cleanRouterUrlInput(rawUrl: string): string {
  return rawUrl.replace(INVISIBLE_CHARS_RE, '').trim();
}

function isBlockedIpv4Octets(octets: number[]): boolean {
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (octets[2] === 0 || octets[2] === 2)) return true;
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function extractMappedIpv4(host: string): number[] | null {
  const mappedDotted = host.match(/^(?:0+:){0,5}ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i)
    ?? host.match(/^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i);
  if (mappedDotted) {
    return [Number(mappedDotted[1]), Number(mappedDotted[2]), Number(mappedDotted[3]), Number(mappedDotted[4])];
  }
  const mappedHex = host.match(/^(?:(?:0+:){0,5}|::)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
  }
  return null;
}

export function isBlockedNetworkHost(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.arpa')) {
    return true;
  }
  if (host.includes(':')) {
    if (host === '::' || host === '::1' || /^(?:0+:){7}0*[01]$/.test(host)) return true;
    if (/^f[cd][0-9a-f]{2}:/i.test(host) || /^fe[89ab][0-9a-f]:/i.test(host)) return true;
    const mapped = extractMappedIpv4(host);
    if (mapped && isBlockedIpv4Octets(mapped)) return true;
    return false;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    return isBlockedIpv4Octets([Number(ipv4[1]), Number(ipv4[2]), Number(ipv4[3]), Number(ipv4[4])]);
  }
  return false;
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

  if (parsed.username || parsed.password) {
    throw new Error(`${envName} cannot embed credentials in the URL.`);
  }

  if (isBlockedNetworkHost(parsed.hostname)) {
    throw new Error(`${envName} cannot point to loopback or private network addresses.`);
  }

  return parsed;
}

const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

/** Normalize a hostname or user-entered domain. Returns null for invalid input. */
export function normalizeDomain(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (!value) return null;
  value = value.replace(/^[a-z]+:\/\//, '');
  value = value.split(/[/?#]/, 1)[0] ?? '';
  value = value.replace(/:\d+$/, '').replace(/\.$/, '');
  if (value.startsWith('www.')) value = value.slice(4);
  if (!value) return null;
  if (IPV4_RE.test(value)) return value;
  if (!DOMAIN_RE.test(value)) return null;
  return value;
}

export function isValidDomain(input: string): boolean {
  return normalizeDomain(input) !== null;
}

/** True when hostname is domain or a subdomain of domain. */
export function domainMatches(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const base = domain.toLowerCase().replace(/\.$/, '');
  if (!host || !base) return false;
  return host === base || host.endsWith(`.${base}`);
}

/** Return the matching override key for a hostname, preferring the most specific key. */
export function findSiteOverrideKey(hostname: string, overrides: Record<string, unknown>): string | null {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  let best: string | null = null;
  for (const key of Object.keys(overrides)) {
    const base = key.toLowerCase();
    if (domainMatches(host, base)) {
      if (!best || base.length > best.length) best = key;
    }
  }
  return best;
}

export function hostnameFromUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isSupportedPageUrl(url: string | undefined | null): boolean {
  return hostnameFromUrl(url) !== null;
}

export function subscriptionOrigin(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    return `${parsed.protocol}//${parsed.hostname}/*`;
  } catch {
    return null;
  }
}

export function validateSubscriptionUrl(url: string): string | null {
  const value = url.trim();
  if (!value || value.length > 2048) return 'Subscription URL is empty or too long.';
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return 'Subscription URL is not valid.';
  }
  if (parsed.protocol !== 'https:') return 'Only HTTPS subscription URLs are allowed.';
  if (parsed.username || parsed.password) return 'Subscription URLs must not contain credentials.';
  if (!parsed.hostname || parsed.hostname.length > 253) return 'Subscription host is not valid.';
  return null;
}

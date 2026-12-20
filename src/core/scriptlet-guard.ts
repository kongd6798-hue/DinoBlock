import { domainMatches } from './domain';

/** Authentication, payment, and OAuth hosts that popups must keep working. */
export const POPUP_ALLOW_DOMAINS = [
  'accounts.google.com',
  'accounts.youtube.com',
  'login.microsoftonline.com',
  'login.live.com',
  'appleid.apple.com',
  'paypal.com',
  'stripe.com',
  'auth0.com',
  'okta.com',
  'facebook.com',
  'github.com',
  'discord.com',
] as const;

export interface PopupGuardEnvironment {
  currentUrl: () => string;
  userActive: () => boolean;
  open: (url?: string | URL, target?: string, features?: string) => unknown;
  isAdHost: (host: string) => boolean;
}

export function isAllowedPopupHost(host: string): boolean {
  return POPUP_ALLOW_DOMAINS.some((domain) => domainMatches(host, domain));
}

function sameSite(left: string, right: string): boolean {
  if (!left || !right) return false;
  return left === right || left.endsWith(`.${right}`) || right.endsWith(`.${left}`);
}

/** Return true only for popups that look like ad popunders or unactivated cross-site traps. */
export function shouldBlockPopup(
  currentUrl: string,
  targetUrl: string,
  userActive: boolean,
  isAdHost: (host: string) => boolean,
): boolean {
  let current: URL;
  let target: URL;
  try {
    current = new URL(currentUrl);
    target = new URL(targetUrl, currentUrl);
  } catch {
    return false;
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  const targetHost = target.hostname.toLowerCase();
  const currentHost = current.hostname.toLowerCase();
  if (!targetHost) return false;
  if (isAllowedPopupHost(targetHost)) return false;
  if (sameSite(targetHost, currentHost)) return false;
  if (isAdHost(targetHost)) return true;
  return !userActive;
}

/** Install a narrow window.open guard. Legitimate popups and auth flows stay intact. */
export function installPopupGuard(env: PopupGuardEnvironment): () => void {
  const original = env.open;
  const guarded = function patchedOpen(
    this: unknown,
    url?: string | URL,
    target?: string,
    features?: string,
  ): unknown {
    let targetLabel = '';
    try {
      if (url !== undefined && url !== null) targetLabel = String(url);
    } catch {
      return original.call(this, url, target, features);
    }
    if (targetLabel) {
      let active = false;
      try {
        active = env.userActive();
      } catch {
        active = false;
      }
      let current = '';
      try {
        current = env.currentUrl();
      } catch {
        current = '';
      }
      let block = false;
      try {
        block = shouldBlockPopup(current, targetLabel, active, env.isAdHost);
      } catch {
        block = false;
      }
      if (block) return null;
    }
    return original.call(this, url, target, features);
  };
  env.open = guarded as PopupGuardEnvironment['open'];
  return () => {
    env.open = original;
  };
}

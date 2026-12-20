/**
 * Packaged MAIN-world scriptlet. The background registers this file only for a small
 * list of ad-monetized link shorteners when the user keeps scriptlet protection on.
 * It never loads remote code and never disables timers.
 */
import { domainMatches } from '../core/domain';
import { installPopupGuard } from '../core/scriptlet-guard';
import { FILTER_DATA } from '../filtering/domains';

declare global {
  interface Window {
    __dinoblockPopupGuard?: boolean;
  }
}

const AD_HOSTS = [...FILTER_DATA.ads, ...FILTER_DATA.popups, ...FILTER_DATA.privacy]
  .map((entry) => entry.domain)
  .filter((domain): domain is string => typeof domain === 'string' && domain.length > 0);

function isAdHost(host: string): boolean {
  return AD_HOSTS.some((domain) => domainMatches(host, domain));
}

try {
  if (!window.__dinoblockPopupGuard) {
    window.__dinoblockPopupGuard = true;
    const userActive = (): boolean => {
      try {
        return navigator.userActivation?.isActive === true;
      } catch {
        return false;
      }
    };
    const env = {
      currentUrl: () => location.href,
      userActive,
      open: window.open,
      isAdHost,
    };
    installPopupGuard(env);
    window.open = env.open as typeof window.open;
  }
} catch {
  // If the page restricts window.open, leave the original page behavior alone.
}

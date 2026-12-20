import { findSiteOverrideKey } from './domain';
import type { Settings } from './types';

/**
 * Narrow, packaged scriptlet sites. These link-shortener and ad-monetized hosts are the only
 * pages where DinoBlock changes window.open behavior. A user can disable scriptlets globally or
 * for one site.
 */
export const SCRIPTLET_SITES = ['exe.io', 'shrinkme.io', 'shrinkearn.com', 'shorturl.at', 'clk.sh'] as const;

export interface ScriptletRegistration {
  matches: string[];
  hosts: string[];
}

function siteAllowsScriptlets(host: string, settings: Settings): boolean {
  const key = findSiteOverrideKey(host, settings.siteOverrides);
  const override = key ? settings.siteOverrides[key] : undefined;
  return override?.enabled !== false && override?.scriptlets !== false;
}

/** Build exact HTTPS match patterns, honoring global and per-site opt-outs. */
export function scriptletRegistration(settings: Settings): ScriptletRegistration {
  if (!settings.enabled || !settings.scriptlets.enabled) return { matches: [], hosts: [] };
  const hosts: string[] = [];
  for (const domain of SCRIPTLET_SITES) {
    for (const host of [domain, `www.${domain}`]) {
      if (!siteAllowsScriptlets(host, settings)) continue;
      hosts.push(host);
    }
  }
  return { matches: hosts.map((host) => `https://${host}/*`), hosts };
}

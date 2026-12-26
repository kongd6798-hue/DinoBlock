import type { FilterMeta, Settings, Stats, Subscription } from './types';

export const EXTENSION_VERSION = '1.6.0';
export const BUNDLED_RULES_VERSION = '1.6.0';
export const REPO_URL = 'https://github.com/kongd6798-hue/DinoLinux';
export const DINOBLOCK_REPO_URL = 'https://github.com/kongd6798-hue/DinoBlock';
export const GITHUB_PROFILE_URL = 'https://github.com/kongd6798-hue';

export const BUILTIN_SUBSCRIPTIONS: Subscription[] = [
  {
    id: 'easylist',
    name: 'EasyList',
    url: 'https://easylist.to/easylist/easylist.txt',
    category: 'ads',
    enabled: false,
    builtin: true,
    license: 'GPLv3 or CC BY-SA 3.0 (EasyList authors)',
  },
  {
    id: 'easyprivacy',
    name: 'EasyPrivacy',
    url: 'https://easylist.to/easylist/easyprivacy.txt',
    category: 'privacy',
    enabled: false,
    builtin: true,
    license: 'GPLv3 or CC BY-SA 3.0 (EasyList authors)',
  },
  {
    id: 'easylist-cookie',
    name: 'EasyList Cookie',
    url: 'https://secure.fanboy.co.nz/fanboy-cookiemonster.txt',
    category: 'distractions',
    enabled: false,
    builtin: true,
    license: 'GPLv3 or CC BY-SA 3.0 (EasyList authors)',
  },
];

export function createDefaultSettings(): Settings {
  return {
    schemaVersion: 1,
    enabled: true,
    startupEnabled: true,
    theme: 'system',
    language: 'auto',
    ads: {
      enabled: true,
      categories: { display: true, popups: true, sponsored: true },
    },
    youtube: {
      enabled: true,
      blockAdRequests: true,
      hideAdSlots: true,
      autoSkip: true,
    },
    cookies: { mode: 'auto' },
    distractions: {
      enabled: true,
      newsletter: true,
      popups: true,
      social: true,
      promos: true,
      notifications: true,
    },
    privacy: { enabled: true, emailTracking: true, liveChat: false, consentManagers: false },
    fingerprinting: { enabled: false },
    gpc: { enabled: false },
    scriptlets: { enabled: true },
    queryCleaning: { enabled: false },
    detectionResistance: { enabled: true },
    referrer: { trimCrossSite: false },
    updates: { channel: 'stable', autoCheck: true },
    customRules: '',
    siteOverrides: {},
    subscriptions: BUILTIN_SUBSCRIPTIONS.map((s) => ({ ...s })),
    autoUpdateFilters: true,
  };
}

export function emptyStats(): Stats {
  return { ads: 0, trackers: 0, cookies: 0, distractions: 0, youtube: 0, cosmetic: 0 };
}

export function createDefaultFilterMeta(): FilterMeta {
  return {
    bundledRulesVersion: BUNDLED_RULES_VERSION,
    lastUpdate: null,
    lastUpdateStatus: 'never',
    lastUpdateMessage: '',
  };
}

export function statsTotal(stats: Stats): number {
  return stats.ads + stats.trackers + stats.cookies + stats.distractions;
}

import { BUILTIN_SUBSCRIPTIONS, createDefaultSettings } from './defaults';
import { normalizeDomain, validateSubscriptionUrl } from './domain';
import type {
  AdCategory,
  CookieMode,
  DistractionCategory,
  Language,
  Settings,
  SiteOverride,
  Subscription,
  SubscriptionCategory,
  Theme,
  UpdateChannel,
} from './types';

const THEMES: Theme[] = ['system', 'dark', 'light'];
const LANGUAGES: Language[] = ['auto', 'en', 'it'];
const COOKIE_MODES: CookieMode[] = ['auto', 'manual', 'disabled'];
const AD_CATEGORIES: AdCategory[] = ['display', 'popups', 'sponsored'];
const DISTRACTION_CATEGORIES: DistractionCategory[] = ['newsletter', 'popups', 'social', 'promos', 'notifications'];
const SUBSCRIPTION_CATEGORIES: SubscriptionCategory[] = ['ads', 'privacy', 'distractions'];
const UPDATE_CHANNELS: UpdateChannel[] = ['stable', 'development'];

export const MAX_CUSTOM_RULES_LENGTH = 100_000;
export const MAX_SITE_OVERRIDES = 100;
export const MAX_SUBSCRIPTIONS = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function sanitizeSiteOverride(value: unknown): SiteOverride | null {
  if (!isRecord(value)) return null;
  const out: SiteOverride = {};
  for (const key of [
    'enabled',
    'ads',
    'youtube',
    'cookies',
    'distractions',
    'privacy',
    'fingerprinting',
    'scriptlets',
    'queryCleaning',
    'detectionResistance',
    'referrer',
  ] as const) {
    if (typeof value[key] === 'boolean') out[key] = value[key];
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function sanitizeSubscription(value: unknown, fallbackId?: string): Subscription | null {
  if (!isRecord(value)) return null;
  const url = typeof value.url === 'string' ? value.url.trim() : '';
  if (validateSubscriptionUrl(url)) return null;
  const rawName = typeof value.name === 'string' ? value.name.trim().slice(0, 80) : '';
  if (!rawName) return null;
  const id = typeof value.id === 'string' && /^[a-z0-9][a-z0-9-]{1,48}$/.test(value.id) ? value.id : fallbackId;
  if (!id) return null;
  return {
    id,
    name: rawName,
    url,
    category: pick(value.category, SUBSCRIPTION_CATEGORIES, 'ads'),
    enabled: bool(value.enabled, false),
    builtin: bool(value.builtin, false),
    license: typeof value.license === 'string' ? value.license.slice(0, 160) : 'See list homepage',
  };
}

/** Lenient normalization used for data read from storage. Never throws. */
export function normalizeSettings(raw: unknown): Settings {
  const defaults = createDefaultSettings();
  if (!isRecord(raw)) return defaults;

  const adsRaw = isRecord(raw.ads) ? raw.ads : {};
  const adsCatsRaw = isRecord(adsRaw.categories) ? adsRaw.categories : {};
  const ytRaw = isRecord(raw.youtube) ? raw.youtube : {};
  const cookiesRaw = isRecord(raw.cookies) ? raw.cookies : {};
  const distRaw = isRecord(raw.distractions) ? raw.distractions : {};
  const privacyRaw = isRecord(raw.privacy) ? raw.privacy : {};
  const fingerprintingRaw = isRecord(raw.fingerprinting) ? raw.fingerprinting : {};
  const gpcRaw = isRecord(raw.gpc) ? raw.gpc : {};
  const scriptletsRaw = isRecord(raw.scriptlets) ? raw.scriptlets : {};
  const queryCleaningRaw = isRecord(raw.queryCleaning) ? raw.queryCleaning : {};
  const detectionResistanceRaw = isRecord(raw.detectionResistance) ? raw.detectionResistance : {};
  const referrerRaw = isRecord(raw.referrer) ? raw.referrer : {};
  const updatesRaw = isRecord(raw.updates) ? raw.updates : {};

  const siteOverrides: Record<string, SiteOverride> = {};
  if (isRecord(raw.siteOverrides)) {
    for (const [key, value] of Object.entries(raw.siteOverrides)) {
      if (Object.keys(siteOverrides).length >= MAX_SITE_OVERRIDES) break;
      const domain = normalizeDomain(key);
      const override = sanitizeSiteOverride(value);
      if (domain && override) siteOverrides[domain] = override;
    }
  }

  const subscriptions = normalizeSubscriptions(raw.subscriptions);

  return {
    schemaVersion: 1,
    enabled: bool(raw.enabled, defaults.enabled),
    startupEnabled: bool(raw.startupEnabled, defaults.startupEnabled),
    theme: pick(raw.theme, THEMES, defaults.theme),
    language: pick(raw.language, LANGUAGES, defaults.language),
    ads: {
      enabled: bool(adsRaw.enabled, defaults.ads.enabled),
      categories: {
        display: bool(adsCatsRaw.display, defaults.ads.categories.display),
        popups: bool(adsCatsRaw.popups, defaults.ads.categories.popups),
        sponsored: bool(adsCatsRaw.sponsored, defaults.ads.categories.sponsored),
      },
    },
    youtube: {
      enabled: bool(ytRaw.enabled, defaults.youtube.enabled),
      blockAdRequests: bool(ytRaw.blockAdRequests, defaults.youtube.blockAdRequests),
      hideAdSlots: bool(ytRaw.hideAdSlots, defaults.youtube.hideAdSlots),
      autoSkip: bool(ytRaw.autoSkip, defaults.youtube.autoSkip),
    },
    cookies: {
      mode: pick(cookiesRaw.mode, COOKIE_MODES, defaults.cookies.mode),
    },
    distractions: {
      enabled: bool(distRaw.enabled, defaults.distractions.enabled),
      newsletter: bool(distRaw.newsletter, defaults.distractions.newsletter),
      popups: bool(distRaw.popups, defaults.distractions.popups),
      social: bool(distRaw.social, defaults.distractions.social),
      promos: bool(distRaw.promos, defaults.distractions.promos),
      notifications: bool(distRaw.notifications, defaults.distractions.notifications),
    },
    privacy: {
      enabled: bool(privacyRaw.enabled, defaults.privacy.enabled),
      emailTracking: bool(privacyRaw.emailTracking, defaults.privacy.emailTracking),
      liveChat: bool(privacyRaw.liveChat, defaults.privacy.liveChat),
      consentManagers: bool(privacyRaw.consentManagers, defaults.privacy.consentManagers),
    },
    fingerprinting: { enabled: bool(fingerprintingRaw.enabled, defaults.fingerprinting.enabled) },
    gpc: { enabled: bool(gpcRaw.enabled, defaults.gpc.enabled) },
    scriptlets: { enabled: bool(scriptletsRaw.enabled, defaults.scriptlets.enabled) },
    queryCleaning: { enabled: bool(queryCleaningRaw.enabled, defaults.queryCleaning.enabled) },
    detectionResistance: {
      enabled: bool(detectionResistanceRaw.enabled, defaults.detectionResistance.enabled),
    },
    referrer: {
      trimCrossSite: bool(referrerRaw.trimCrossSite, defaults.referrer.trimCrossSite),
    },
    updates: {
      channel: pick(updatesRaw.channel, UPDATE_CHANNELS, defaults.updates.channel),
      autoCheck: bool(updatesRaw.autoCheck, defaults.updates.autoCheck),
    },
    customRules: typeof raw.customRules === 'string' ? raw.customRules.slice(0, MAX_CUSTOM_RULES_LENGTH) : '',
    siteOverrides,
    subscriptions,
    autoUpdateFilters: bool(raw.autoUpdateFilters, defaults.autoUpdateFilters),
  };
}

function normalizeSubscriptions(raw: unknown): Subscription[] {
  const list = Array.isArray(raw) ? raw : [];
  const byId = new Map<string, Subscription>();
  for (const item of list.slice(0, MAX_SUBSCRIPTIONS)) {
    const sub = sanitizeSubscription(item);
    if (sub) byId.set(sub.id, sub);
  }
  // Keep built-in presets available even if storage lost them.
  for (const preset of BUILTIN_SUBSCRIPTIONS) {
    if (!byId.has(preset.id)) byId.set(preset.id, { ...preset });
  }
  return [...byId.values()].slice(0, MAX_SUBSCRIPTIONS);
}

export interface StrictImportResult {
  ok: boolean;
  settings?: Settings;
  error?: string;
}

/** Validate a configuration JSON object before import. Invalid input is rejected, not silently guessed. */
export function parseImportedSettings(raw: unknown): StrictImportResult {
  if (!isRecord(raw)) return { ok: false, error: 'The configuration must be a JSON object.' };
  if ('schemaVersion' in raw && raw.schemaVersion !== 1) {
    return { ok: false, error: 'Unsupported configuration schema version.' };
  }
  if (typeof raw.customRules === 'string' && raw.customRules.length > MAX_CUSTOM_RULES_LENGTH) {
    return { ok: false, error: 'Custom rules are too long.' };
  }
  if (raw.siteOverrides !== undefined && !isRecord(raw.siteOverrides)) {
    return { ok: false, error: 'siteOverrides must be an object.' };
  }
  if (isRecord(raw.siteOverrides)) {
    const keys = Object.keys(raw.siteOverrides);
    if (keys.length > MAX_SITE_OVERRIDES) return { ok: false, error: 'Too many site overrides.' };
    for (const key of keys) {
      if (!normalizeDomain(key)) return { ok: false, error: `Invalid site domain: ${key}` };
      if (!isRecord(raw.siteOverrides[key])) return { ok: false, error: `Invalid site override for ${key}` };
    }
  }
  if (raw.subscriptions !== undefined) {
    if (!Array.isArray(raw.subscriptions)) return { ok: false, error: 'subscriptions must be an array.' };
    if (raw.subscriptions.length > MAX_SUBSCRIPTIONS) return { ok: false, error: 'Too many subscriptions.' };
    for (const item of raw.subscriptions) {
      if (!isRecord(item)) return { ok: false, error: 'Each subscription must be an object.' };
      const urlError = typeof item.url === 'string' ? validateSubscriptionUrl(item.url) : 'Missing subscription URL.';
      if (urlError) return { ok: false, error: urlError };
      if (typeof item.name !== 'string' || !item.name.trim()) return { ok: false, error: 'Subscription name is required.' };
    }
  }
  return { ok: true, settings: normalizeSettings(raw) };
}

export function settingsEqual(a: Settings, b: Settings): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Merge a partial settings patch into a full Settings object, then normalize it. */
export function mergeSettingsPatch(base: Settings, patch: unknown): Settings {
  if (!isRecord(patch)) return base;
  const merged: Record<string, unknown> = { ...base };
  for (const key of [
    'enabled',
    'startupEnabled',
    'theme',
    'language',
    'customRules',
    'autoUpdateFilters',
    'siteOverrides',
    'subscriptions',
  ] as const) {
    if (key in patch) merged[key] = patch[key];
  }
  for (const key of [
    'ads',
    'youtube',
    'cookies',
    'distractions',
    'privacy',
    'fingerprinting',
    'gpc',
    'scriptlets',
    'queryCleaning',
    'detectionResistance',
    'referrer',
    'updates',
  ] as const) {
    if (isRecord(patch[key])) {
      const baseSection = base[key] as unknown as Record<string, unknown>;
      const nextSection: Record<string, unknown> = { ...baseSection, ...(patch[key] as Record<string, unknown>) };
      if (key === 'ads' && isRecord((patch[key] as Record<string, unknown>).categories)) {
        nextSection.categories = {
          ...(base.ads.categories as unknown as Record<string, unknown>),
          ...((patch[key] as Record<string, unknown>).categories as Record<string, unknown>),
        };
      }
      merged[key] = nextSection;
    }
  }
  return normalizeSettings(merged);
}

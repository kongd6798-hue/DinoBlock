import {
  BUNDLED_RULES_VERSION,
  EXTENSION_VERSION,
  createDefaultFilterMeta,
  createDefaultSettings,
  emptyStats,
} from '../core/defaults';
import { normalizeDomain, validateSubscriptionUrl } from '../core/domain';
import { scriptletRegistration } from '../core/scriptlets';
import {
  UpdateError,
  chooseUpdateAction,
  createDefaultUpdateState,
  evaluateReleases,
  fetchGithubReleases,
  isUpdateAvailable,
  normalizeUpdateState,
  shouldRunScheduledCheck,
  updateStateAfterFailure,
  type FetchLike,
  type UpdateActionKind,
} from '../core/update';
import {
  MAX_SITE_OVERRIDES,
  MAX_SUBSCRIPTIONS,
  mergeSettingsPatch,
  normalizeSettings,
  parseImportedSettings,
  sanitizeSiteOverride,
  sanitizeSubscription,
} from '../core/settings';
import {
  addStats,
  eventForContentBatch,
  eventForMatchedRule,
  sanitizeStats,
  statsTotal,
  type ObservedEvent,
} from '../core/stats';
import type {
  Diagnostics,
  DnrRule,
  FilterMeta,
  FilterUpdateReport,
  RuleCategory,
  Settings,
  SiteOverride,
  Stats,
  SubscriptionCacheEntry,
  SubscriptionUpdateResult,
  UpdateState,
} from '../core/types';
import { MAX_SUBSCRIPTION_RULES, buildDynamicRules, enabledStaticRulesets, validateRuleSet } from '../filtering/rules';
import { parseAbpList } from '../filtering/parser';

const KEYS = {
  settings: 'settings',
  total: 'statsTotal',
  session: 'statsSession',
  filterMeta: 'filterMeta',
  cache: 'subscriptionCache',
  rulesHash: 'rulesHash',
  lastPoll: 'lastMatchedPoll',
  updateState: 'updateState',
  updateEtag: 'updateEtag',
} as const;

const MAX_RULES_PER_SUBSCRIPTION = 3000;
const MAX_SUBSCRIPTION_BYTES = 5_000_000;
const STATS_POLL_ALARM = 'dinoblock-stats-poll';
const FILTER_UPDATE_ALARM = 'dinoblock-filter-update';
const UPDATE_CHECK_ALARM = 'dinoblock-update-check';
const SCRIPTLET_SCRIPT_ID = 'dinoblock-scriptlets';
const UPDATE_FETCH_TIMEOUT_MS = 15_000;

let settings: Settings = createDefaultSettings();
let sessionStats: Stats = emptyStats();
let totalStats: Stats = emptyStats();
let filterMeta: FilterMeta = createDefaultFilterMeta();
let subscriptionCache: Record<string, SubscriptionCacheEntry> = {};
let ruleMeta: Record<string, RuleCategory> = {};
let dynamicCounts = {
  customRuleCount: 0,
  subscriptionRuleCount: 0,
  siteAllowRuleCount: 0,
  siteCategoryAllowRuleCount: 0,
  truncated: false,
};
let initPromise: Promise<void> | null = null;
let statsTimer: number | null = null;
let lastMatchedPoll = 0;
let useDebugEvents = false;
let pollInFlight: Promise<void> | null = null;
let updateState: UpdateState = createDefaultUpdateState(EXTENSION_VERSION, 'stable');
let updateEtag = '';
let updateCheckInFlight: Promise<UpdateState> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeFilterMeta(raw: unknown): FilterMeta {
  const defaults = createDefaultFilterMeta();
  if (!isRecord(raw)) return defaults;
  const status = raw.lastUpdateStatus;
  return {
    bundledRulesVersion: BUNDLED_RULES_VERSION,
    lastUpdate: typeof raw.lastUpdate === 'number' && Number.isFinite(raw.lastUpdate) ? raw.lastUpdate : null,
    lastUpdateStatus: status === 'success' || status === 'error' || status === 'never' ? status : 'never',
    lastUpdateMessage: typeof raw.lastUpdateMessage === 'string' ? raw.lastUpdateMessage.slice(0, 500) : '',
  };
}

function sanitizeSubscriptionCache(raw: unknown): Record<string, SubscriptionCacheEntry> {
  const out: Record<string, SubscriptionCacheEntry> = {};
  if (!isRecord(raw)) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (!isRecord(value) || !Array.isArray(value.rules)) continue;
    if (value.rules.length > MAX_SUBSCRIPTION_RULES) continue;
    const validation = validateRuleSet(value.rules, { maxRules: MAX_SUBSCRIPTION_RULES });
    if (!validation.ok) continue;
    out[id] = {
      rules: value.rules as DnrRule[],
      ruleCount: typeof value.ruleCount === 'number' ? value.ruleCount : value.rules.length,
      unsupportedCount: typeof value.unsupportedCount === 'number' ? value.unsupportedCount : 0,
      truncated: Boolean(value.truncated),
      lastUpdated: typeof value.lastUpdated === 'number' ? value.lastUpdated : 0,
      fingerprint: typeof value.fingerprint === 'string' ? value.fingerprint : '',
    };
  }
  return out;
}

function rulesHashFor(nextSettings: Settings, cache: Record<string, SubscriptionCacheEntry>): string {
  const cachePart: Record<string, string> = {};
  for (const [id, entry] of Object.entries(cache)) cachePart[id] = entry.fingerprint;
  return JSON.stringify({
    enabled: nextSettings.enabled,
    ads: nextSettings.ads,
    youtube: nextSettings.youtube,
    privacy: nextSettings.privacy,
    gpc: nextSettings.gpc,
    referrer: nextSettings.referrer,
    siteOverrides: nextSettings.siteOverrides,
    customRules: nextSettings.customRules,
    subscriptions: nextSettings.subscriptions.map((s) => ({ id: s.id, enabled: s.enabled, category: s.category })),
    cache: cachePart,
  });
}

async function persistStatsNow(): Promise<void> {
  if (statsTimer !== null) {
    clearTimeout(statsTimer);
    statsTimer = null;
  }
  await Promise.all([
    chrome.storage.session.set({ [KEYS.session]: sessionStats }),
    chrome.storage.local.set({ [KEYS.total]: totalStats }),
  ]);
}

function scheduleStatsPersist(): void {
  if (statsTimer !== null) return;
  statsTimer = setTimeout(() => {
    statsTimer = null;
    void persistStatsNow().catch((error) => console.warn('DinoBlock: stats save failed', error));
  }, 400) as unknown as number;
}

function applyObservedEvent(event: ObservedEvent | null): void {
  if (!event) return;
  const hasValue = Object.values(event).some((value) => typeof value === 'number' && value > 0);
  if (!hasValue) return;
  sessionStats = addStats(sessionStats, event);
  totalStats = addStats(totalStats, event);
  scheduleStatsPersist();
}

async function ensureAlarms(): Promise<void> {
  try {
    await chrome.alarms.create(STATS_POLL_ALARM, { periodInMinutes: 1 });
    await chrome.alarms.create(FILTER_UPDATE_ALARM, { periodInMinutes: 1440 });
    await chrome.alarms.create(UPDATE_CHECK_ALARM, { periodInMinutes: 1440 });
  } catch (error) {
    console.warn('DinoBlock: could not create alarms', error);
  }
}

function installedVersion(): string {
  try {
    return chrome.runtime.getManifest().version || EXTENSION_VERSION;
  } catch {
    return EXTENSION_VERSION;
  }
}

async function persistUpdateState(): Promise<void> {
  await chrome.storage.local.set({ [KEYS.updateState]: updateState });
}

async function applyUpdateBadge(): Promise<void> {
  try {
    if (isUpdateAvailable(updateState)) {
      const version = updateState.latest?.version ?? '';
      await chrome.action.setBadgeBackgroundColor({ color: '#D93025' });
      await chrome.action.setBadgeText({ text: '!' });
      const title =
        chrome.i18n.getMessage('actionTitleUpdate', [version]) || `DinoBlock — Update ${version} available`;
      await chrome.action.setTitle({ title });
    } else {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setTitle({
        title: chrome.i18n.getMessage('actionTitle') || 'DinoBlock — Ad & Privacy Protection',
      });
    }
  } catch (error) {
    console.warn('DinoBlock: update badge could not be set', error);
  }
}

/** Register the packaged MAIN-world scriptlet only for enabled, non-excepted sites. */
async function syncScriptlets(): Promise<void> {
  try {
    if (!chrome.scripting?.getRegisteredContentScripts) return;
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPTLET_SCRIPT_ID] });
    const registration = scriptletRegistration(settings);
    if (registration.matches.length > 0) {
      const script: chrome.scripting.RegisteredContentScript = {
        id: SCRIPTLET_SCRIPT_ID,
        matches: registration.matches,
        js: ['scriptlets-page.js'],
        runAt: 'document_start',
        world: 'MAIN',
        allFrames: false,
        persistAcrossSessions: true,
      };
      if (existing.length > 0) {
        await chrome.scripting.updateContentScripts([script]);
      } else {
        await chrome.scripting.registerContentScripts([script]);
      }
    } else if (existing.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: [SCRIPTLET_SCRIPT_ID] });
    }
  } catch (error) {
    console.warn('DinoBlock: scriptlet registration failed', error);
  }
}

async function checkForUpdates(force: boolean): Promise<UpdateState> {
  if (updateCheckInFlight) return updateCheckInFlight;
  const currentVersion = installedVersion();
  const channel = settings.updates.channel;
  updateState = normalizeUpdateState(updateState, currentVersion, channel);
  if (!force) {
    if (!settings.updates.autoCheck) return updateState;
    if (!shouldRunScheduledCheck(updateState)) return updateState;
  }

  const run = (async (): Promise<UpdateState> => {
    updateState = { ...updateState, channel, currentVersion, status: 'checking', error: null };
    const now = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPDATE_FETCH_TIMEOUT_MS);
    try {
      const fetchImpl = globalThis.fetch.bind(globalThis) as unknown as FetchLike;
      const result = await fetchGithubReleases(fetchImpl, {
        etag: updateEtag || null,
        now,
        signal: controller.signal,
      });
      if (result.notModified) {
        updateState = {
          ...updateState,
          channel,
          currentVersion,
          status: isUpdateAvailable(updateState, currentVersion) ? 'available' : 'up_to_date',
          checkedAt: now,
          error: null,
          retryAt: null,
        };
      } else {
        updateEtag = result.etag ?? '';
        await chrome.storage.local.set({ [KEYS.updateEtag]: updateEtag });
        const evaluated = evaluateReleases(result.releases, currentVersion, channel);
        updateState = {
          ...updateState,
          channel,
          currentVersion,
          status: evaluated.status,
          latest: evaluated.latest,
          checkedAt: now,
          error: null,
          retryAt: null,
        };
      }
    } catch (error) {
      updateState = updateStateAfterFailure(updateState, error, currentVersion, channel);
    } finally {
      clearTimeout(timer);
    }
    try {
      await persistUpdateState();
    } catch (error) {
      console.warn('DinoBlock: update state save failed', error);
    }
    await applyUpdateBadge();
    return updateState;
  })();

  updateCheckInFlight = run.finally(() => {
    updateCheckInFlight = null;
  });
  return updateCheckInFlight;
}

function maybeAutoCheckUpdates(): void {
  if (!settings.updates.autoCheck) return;
  if (!shouldRunScheduledCheck(updateState)) return;
  void checkForUpdates(false).catch((error) => console.warn('DinoBlock: automatic update check failed', error));
}

function requestChromeUpdateCheck(): Promise<string> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.requestUpdateCheck((status) => resolve(status));
    } catch {
      resolve('error');
    }
  });
}

interface PerformUpdateResult {
  ok: boolean;
  action?: UpdateActionKind;
  url?: string;
  messageKey?: string;
  error?: string;
}

async function performUpdateAction(): Promise<PerformUpdateResult> {
  if (!isUpdateAvailable(updateState) || !updateState.latest) {
    return { ok: false, error: 'No verified update is available.', messageKey: 'popupUpdateUnavailable' };
  }
  let installType = 'development';
  try {
    const self = await chrome.management.getSelf();
    installType = self.installType;
  } catch {
    installType = 'development';
  }
  let checkStatus = 'not_checked';
  if (installType !== 'development') {
    checkStatus = await requestChromeUpdateCheck();
  }
  const chosen = chooseUpdateAction(installType, checkStatus, updateState.latest);
  if (chosen.url) {
    try {
      await chrome.tabs.create({ url: chosen.url });
    } catch (error) {
      return { ok: false, error: errorMessage(error), messageKey: 'popupUpdateActionError' };
    }
  }
  return { ok: true, action: chosen.action, url: chosen.url, messageKey: chosen.messageKey };
}

async function syncRules(force: boolean): Promise<void> {
  const built = buildDynamicRules({ settings, subscriptionCache });
  ruleMeta = built.ruleMeta;
  dynamicCounts = {
    customRuleCount: built.customRuleCount,
    subscriptionRuleCount: built.subscriptionRuleCount,
    siteAllowRuleCount: built.siteAllowRuleCount,
    siteCategoryAllowRuleCount: built.siteCategoryAllowRuleCount,
    truncated: built.truncated,
  };

  const validation = validateRuleSet(built.rules, { maxRules: 30_000 });
  if (!validation.ok) {
    throw new Error(`Dynamic rules are invalid: ${validation.errors.slice(0, 3).join(' ')}`);
  }

  const hash = rulesHashFor(settings, subscriptionCache);
  if (!force) {
    const stored = await chrome.storage.session.get(KEYS.rulesHash);
    if (stored[KEYS.rulesHash] === hash) return;
  }

  const wanted = enabledStaticRulesets(settings);
  const wantedSet = new Set<string>(wanted);
  const current = await chrome.declarativeNetRequest.getEnabledRulesets();
  const enableRulesetIds: string[] = wanted.filter((id) => !current.includes(id));
  const disableRulesetIds: string[] = current.filter((id) => !wantedSet.has(id));
  if (enableRulesetIds.length || disableRulesetIds.length) {
    await chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds, disableRulesetIds });
  }

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((rule) => rule.id);
  const update: { removeRuleIds: number[]; addRules?: chrome.declarativeNetRequest.Rule[] } = { removeRuleIds };
  if (built.rules.length) {
    update.addRules = built.rules as unknown as chrome.declarativeNetRequest.Rule[];
  }
  await chrome.declarativeNetRequest.updateDynamicRules(update);
  await chrome.storage.session.set({ [KEYS.rulesHash]: hash });
}

async function init(): Promise<void> {
  const [local, session] = await Promise.all([
    chrome.storage.local.get([
      KEYS.settings,
      KEYS.total,
      KEYS.filterMeta,
      KEYS.cache,
      KEYS.updateState,
      KEYS.updateEtag,
    ]),
    chrome.storage.session.get([KEYS.session, KEYS.lastPoll]),
  ]);

  settings = normalizeSettings(local[KEYS.settings]);
  totalStats = sanitizeStats(local[KEYS.total]);
  sessionStats = sanitizeStats(session[KEYS.session]);
  filterMeta = normalizeFilterMeta(local[KEYS.filterMeta]);
  subscriptionCache = sanitizeSubscriptionCache(local[KEYS.cache]);
  updateState = normalizeUpdateState(local[KEYS.updateState], installedVersion(), settings.updates.channel);
  updateEtag = typeof local[KEYS.updateEtag] === 'string' ? (local[KEYS.updateEtag] as string) : '';
  lastMatchedPoll = typeof session[KEYS.lastPoll] === 'number' ? (session[KEYS.lastPoll] as number) : Date.now();
  useDebugEvents = Boolean(chrome.declarativeNetRequest.onRuleMatchedDebug);

  // Persist normalized defaults so later reads are consistent.
  await chrome.storage.local.set({
    [KEYS.settings]: settings,
    [KEYS.total]: totalStats,
    [KEYS.filterMeta]: filterMeta,
    [KEYS.cache]: subscriptionCache,
    [KEYS.updateState]: updateState,
    [KEYS.updateEtag]: updateEtag,
  });
  await chrome.storage.session.set({ [KEYS.session]: sessionStats, [KEYS.lastPoll]: lastMatchedPoll });

  await ensureAlarms();
  try {
    await syncRules(false);
  } catch (error) {
    console.error('DinoBlock: initial rule sync failed', error);
  }
  await syncScriptlets();
  await applyUpdateBadge();

  if (!useDebugEvents) {
    void pollMatchedRules().catch((error) => console.warn('DinoBlock: matched-rule poll failed', error));
  }
  maybeAutoCheckUpdates();
}

function ensureInit(): Promise<void> {
  if (!initPromise) {
    initPromise = init().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

async function pollMatchedRules(): Promise<void> {
  if (useDebugEvents) return;
  if (pollInFlight) return pollInFlight;
  pollInFlight = (async () => {
    const since = lastMatchedPoll || Date.now();
    const now = Date.now();
    try {
      const result = await chrome.declarativeNetRequest.getMatchedRules({ minTimeStamp: since });
      for (const matched of result.rulesMatchedInfo ?? []) {
        applyObservedEvent(eventForMatchedRule(matched.rule.rulesetId, matched.rule.ruleId, ruleMeta));
      }
      lastMatchedPoll = now;
      await chrome.storage.session.set({ [KEYS.lastPoll]: lastMatchedPoll });
    } catch (error) {
      // getMatchedRules can fail if the feedback permission is unavailable. Keep counters honest.
      console.warn('DinoBlock: getMatchedRules unavailable', error);
    } finally {
      pollInFlight = null;
    }
  })();
  return pollInFlight;
}

async function saveSettings(next: Settings): Promise<void> {
  settings = next;
  await chrome.storage.local.set({ [KEYS.settings]: settings });
}

/** Validate, save, and apply settings. Rolls back if the browser rejects the rule update. */
async function applySettings(next: Settings): Promise<{ ok: boolean; error?: string }> {
  const built = buildDynamicRules({ settings: next, subscriptionCache });
  const validation = validateRuleSet(built.rules, { maxRules: 30_000 });
  if (!validation.ok) {
    return { ok: false, error: `Rules are invalid: ${validation.errors.slice(0, 3).join(' ')}` };
  }
  const previous = settings;
  const channelChanged = next.updates.channel !== previous.updates.channel;
  const autoCheckEnabled = !previous.updates.autoCheck && next.updates.autoCheck;
  await saveSettings(next);
  try {
    await syncRules(true);
    await syncScriptlets();
    if (channelChanged) {
      updateState = {
        ...createDefaultUpdateState(installedVersion(), next.updates.channel),
        dismissedVersion: updateState.dismissedVersion,
      };
      updateEtag = '';
      await chrome.storage.local.set({ [KEYS.updateState]: updateState, [KEYS.updateEtag]: updateEtag });
      await applyUpdateBadge();
    }
    if (channelChanged || autoCheckEnabled) {
      void checkForUpdates(true).catch((error) => console.warn('DinoBlock: update check after settings failed', error));
    }
    return { ok: true };
  } catch (error) {
    await saveSettings(previous);
    try {
      await syncRules(true);
      await syncScriptlets();
    } catch (rollbackError) {
      console.error('DinoBlock: rollback sync failed', rollbackError);
    }
    return { ok: false, error: `Could not apply rules: ${errorMessage(error)}` };
  }
}

function statePayload() {
  return {
    settings,
    session: sessionStats,
    total: totalStats,
    filterMeta,
    version: installedVersion(),
    update: updateState,
    subscriptionStatus: Object.fromEntries(
      settings.subscriptions.map((sub) => {
        const cached = subscriptionCache[sub.id];
        return [
          sub.id,
          {
            ruleCount: cached?.ruleCount ?? 0,
            unsupportedCount: cached?.unsupportedCount ?? 0,
            truncated: cached?.truncated ?? false,
            lastUpdated: cached?.lastUpdated ?? 0,
          },
        ];
      }),
    ),
  };
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function looksLikeFilterList(text: string): boolean {
  const sample = text.slice(0, 50_000);
  return /\[Adblock[^\]]*\]/i.test(sample) || /^!\s*(Title|Version|Last modified):/im.test(sample) || /^\|\|[^\s]+/m.test(sample);
}

async function fetchSubscriptionText(url: string): Promise<string> {
  const urlError = validateSubscriptionUrl(url);
  if (urlError) throw new Error(urlError);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_SUBSCRIPTION_BYTES) throw new Error('Filter list is larger than 5 MB.');
    if (!looksLikeFilterList(text)) throw new Error('Response does not look like a filter list.');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

async function updateFilters(): Promise<FilterUpdateReport> {
  const enabledSubs = settings.subscriptions.filter((sub) => sub.enabled);
  const results: SubscriptionUpdateResult[] = [];
  const updatedAt = Date.now();

  if (enabledSubs.length === 0) {
    filterMeta = { ...filterMeta, lastUpdateMessage: 'No subscriptions are enabled. Bundled rules are current.' };
    await chrome.storage.local.set({ [KEYS.filterMeta]: filterMeta });
    return {
      ok: true,
      updatedAt,
      results,
      message: 'No subscriptions are enabled. Bundled rules are current.',
    };
  }

  const nextCache: Record<string, SubscriptionCacheEntry> = { ...subscriptionCache };
  for (const sub of enabledSubs) {
    try {
      const text = await fetchSubscriptionText(sub.url);
      const parsed = parseAbpList(text, sub.category, 30_000, MAX_RULES_PER_SUBSCRIPTION);
      const validation = validateRuleSet(parsed.rules, { maxRules: MAX_RULES_PER_SUBSCRIPTION });
      if (!validation.ok) throw new Error(`Downloaded rules are invalid: ${validation.errors[0] ?? 'unknown error'}`);
      const fingerprint = await sha256Hex(text);
      nextCache[sub.id] = {
        rules: parsed.rules,
        ruleCount: parsed.rules.length,
        unsupportedCount: parsed.unsupportedCount + parsed.cosmeticCount,
        truncated: parsed.truncated,
        lastUpdated: updatedAt,
        fingerprint,
      };
      results.push({
        id: sub.id,
        name: sub.name,
        ok: true,
        ruleCount: parsed.rules.length,
        unsupportedCount: parsed.unsupportedCount + parsed.cosmeticCount,
        truncated: parsed.truncated,
        lastUpdated: updatedAt,
      });
    } catch (error) {
      const old = subscriptionCache[sub.id];
      results.push({
        id: sub.id,
        name: sub.name,
        ok: false,
        ruleCount: old?.ruleCount ?? 0,
        unsupportedCount: old?.unsupportedCount ?? 0,
        truncated: old?.truncated ?? false,
        error: errorMessage(error),
        lastUpdated: old?.lastUpdated,
      });
    }
  }

  const okCount = results.filter((r) => r.ok).length;
  const failCount = results.length - okCount;
  const previousCache = subscriptionCache;
  subscriptionCache = nextCache;

  let applyError: string | null = null;
  try {
    await syncRules(true);
  } catch (error) {
    applyError = errorMessage(error);
    subscriptionCache = previousCache;
    try {
      await syncRules(true);
    } catch (rollbackError) {
      console.error('DinoBlock: filter rollback failed', rollbackError);
    }
  }

  const ok = failCount === 0 && !applyError;
  const message = applyError
    ? `Rules could not be applied: ${applyError}`
    : okCount === 0
      ? `Update failed: ${results.map((r) => `${r.name}: ${r.error ?? 'error'}`).join('; ')}`
      : `${okCount} list(s) updated${failCount ? `, ${failCount} failed` : ''}.`;

  filterMeta = {
    ...filterMeta,
    lastUpdate: okCount > 0 && !applyError ? updatedAt : filterMeta.lastUpdate,
    lastUpdateStatus: applyError ? 'error' : okCount > 0 ? 'success' : 'error',
    lastUpdateMessage: message,
  };
  await chrome.storage.local.set({ [KEYS.cache]: subscriptionCache, [KEYS.filterMeta]: filterMeta });

  return { ok, updatedAt, results, message };
}

async function getDiagnostics(): Promise<Diagnostics> {
  const [enabledRulesets, dynamicRules, platform, storageBytes] = await Promise.all([
    chrome.declarativeNetRequest.getEnabledRulesets(),
    chrome.declarativeNetRequest.getDynamicRules(),
    chrome.runtime.getPlatformInfo(),
    new Promise<number | null>((resolve) => {
      try {
        chrome.storage.local.getBytesInUse(null, (bytes) => resolve(typeof bytes === 'number' ? bytes : null));
      } catch {
        resolve(null);
      }
    }),
  ]);
  return {
    version: chrome.runtime.getManifest().version,
    chromeVersion: navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ?? 'unknown',
    platform: `${platform.os}/${platform.arch}`,
    enabledRulesets,
    dynamicRuleCount: dynamicRules.length,
    dynamicRuleLimit: 30_000,
    customRuleCount: dynamicCounts.customRuleCount,
    subscriptionRuleCount: dynamicCounts.subscriptionRuleCount,
    siteAllowRuleCount: dynamicCounts.siteAllowRuleCount,
    siteCategoryAllowRuleCount: dynamicCounts.siteCategoryAllowRuleCount,
    lastUpdate: filterMeta.lastUpdate,
    storageBytes,
    truncated: dynamicCounts.truncated,
  };
}

async function handleMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
): Promise<Record<string, unknown>> {
  if (!isRecord(message) || typeof message.type !== 'string') return { ok: false, error: 'Invalid message.' };
  const type = message.type;
  const fromContentScript = Boolean(sender.tab && sender.url && !sender.url.startsWith('chrome-extension://') && !sender.url.startsWith('chrome://'));

  if (type === 'dinoblock:event') {
    if (!fromContentScript) return { ok: false, error: 'Events are accepted only from content scripts.' };
    await ensureInit();
    applyObservedEvent(eventForContentBatch(isRecord(message.batch) ? message.batch : {}));
    return { ok: true };
  }

  if (fromContentScript) return { ok: false, error: 'This action is not available to content scripts.' };

  await ensureInit();

  switch (type) {
    case 'dinoblock:getState': {
      await pollMatchedRules();
      await persistStatsNow();
      return { ok: true, state: statePayload() };
    }
    case 'dinoblock:updateSettings': {
      const next = mergeSettingsPatch(settings, message.patch);
      const result = await applySettings(next);
      return result.ok ? { ok: true, state: statePayload() } : { ok: false, error: result.error };
    }
    case 'dinoblock:setSiteOverride': {
      const domain = normalizeDomain(typeof message.domain === 'string' ? message.domain : '');
      if (!domain) return { ok: false, error: 'Invalid site domain.' };
      const rawOverride = message.override;
      const overrides: Record<string, SiteOverride> = { ...settings.siteOverrides };
      if (rawOverride === null || rawOverride === undefined) {
        delete overrides[domain];
      } else {
        const override = sanitizeSiteOverride(rawOverride);
        if (!override) {
          delete overrides[domain];
        } else {
          if (!(domain in overrides) && Object.keys(overrides).length >= MAX_SITE_OVERRIDES) {
            return { ok: false, error: `Site exceptions are limited to ${MAX_SITE_OVERRIDES} entries.` };
          }
          overrides[domain] = override;
        }
      }
      const result = await applySettings({ ...settings, siteOverrides: overrides });
      return result.ok ? { ok: true, state: statePayload() } : { ok: false, error: result.error };
    }
    case 'dinoblock:resetStats': {
      const scope = message.scope;
      if (scope === 'session' || scope === 'all') sessionStats = emptyStats();
      if (scope === 'total' || scope === 'all') totalStats = emptyStats();
      await persistStatsNow();
      return { ok: true, state: statePayload() };
    }
    case 'dinoblock:updateFilters': {
      const report = await updateFilters();
      return { ok: report.ok, report, state: statePayload(), error: report.ok ? undefined : report.message };
    }
    case 'dinoblock:importConfig': {
      if (typeof message.json !== 'string') return { ok: false, error: 'Missing configuration JSON.' };
      let parsed: unknown;
      try {
        parsed = JSON.parse(message.json);
      } catch {
        return { ok: false, error: 'The file is not valid JSON.' };
      }
      const imported = parseImportedSettings(parsed);
      if (!imported.ok || !imported.settings) return { ok: false, error: imported.error ?? 'Invalid configuration.' };
      const result = await applySettings(imported.settings);
      return result.ok ? { ok: true, state: statePayload() } : { ok: false, error: result.error };
    }
    case 'dinoblock:resetSettings': {
      const defaults = createDefaultSettings();
      const result = await applySettings(defaults);
      if (result.ok) {
        subscriptionCache = {};
        filterMeta = createDefaultFilterMeta();
        await chrome.storage.local.set({ [KEYS.cache]: subscriptionCache, [KEYS.filterMeta]: filterMeta });
        await syncRules(true);
      }
      return result.ok ? { ok: true, state: statePayload() } : { ok: false, error: result.error };
    }
    case 'dinoblock:getDiagnostics': {
      await pollMatchedRules();
      return { ok: true, diagnostics: await getDiagnostics() };
    }
    case 'dinoblock:syncStats': {
      await pollMatchedRules();
      await persistStatsNow();
      return { ok: true, state: statePayload() };
    }
    case 'dinoblock:checkUpdates': {
      await checkForUpdates(Boolean(message.force));
      return { ok: true, update: updateState, state: statePayload() };
    }
    case 'dinoblock:dismissUpdate': {
      const version = typeof message.version === 'string' ? message.version : updateState.latest?.version;
      if (version) {
        updateState = { ...updateState, dismissedVersion: version };
        await persistUpdateState();
      }
      return { ok: true, state: statePayload() };
    }
    case 'dinoblock:performUpdate': {
      const result = await performUpdateAction();
      return { ...result, state: statePayload() };
    }
    case 'dinoblock:addSubscription': {
      if (settings.subscriptions.length >= MAX_SUBSCRIPTIONS) {
        return { ok: false, error: `Subscriptions are limited to ${MAX_SUBSCRIPTIONS} entries.` };
      }
      const raw = isRecord(message.subscription) ? message.subscription : {};
      const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const sub = sanitizeSubscription({ ...raw, id, builtin: false }, id);
      if (!sub) return { ok: false, error: 'Subscription name or HTTPS URL is invalid.' };
      if (settings.subscriptions.some((s) => s.url === sub.url)) {
        return { ok: false, error: 'This subscription URL already exists.' };
      }
      const next = { ...settings, subscriptions: [...settings.subscriptions, sub] };
      const result = await applySettings(next);
      return result.ok ? { ok: true, state: statePayload() } : { ok: false, error: result.error };
    }
    case 'dinoblock:removeSubscription': {
      const id = typeof message.id === 'string' ? message.id : '';
      const target = settings.subscriptions.find((s) => s.id === id);
      if (!target) return { ok: false, error: 'Subscription not found.' };
      if (target.builtin) return { ok: false, error: 'Built-in lists can be disabled but not removed.' };
      const next = { ...settings, subscriptions: settings.subscriptions.filter((s) => s.id !== id) };
      const result = await applySettings(next);
      if (!result.ok) return { ok: false, error: result.error };
      const nextCache = { ...subscriptionCache };
      delete nextCache[id];
      subscriptionCache = nextCache;
      await chrome.storage.local.set({ [KEYS.cache]: subscriptionCache });
      await syncRules(true).catch((error) => console.warn('DinoBlock: cache cleanup sync failed', error));
      return { ok: true, state: statePayload() };
    }
    default:
      return { ok: false, error: `Unknown message type: ${type}` };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void handleMessage(message, sender)
    .then((response) => sendResponse(response))
    .catch((error) => {
      console.error('DinoBlock: message handler failed', error);
      sendResponse({ ok: false, error: errorMessage(error) });
    });
  return true;
});

if (chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener((info) => {
    void ensureInit()
      .then(() => {
        applyObservedEvent(eventForMatchedRule(info.rule.rulesetId, info.rule.ruleId, ruleMeta));
      })
      .catch((error) => console.warn('DinoBlock: debug event failed', error));
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  void ensureInit()
    .then(async () => {
      if (alarm.name === STATS_POLL_ALARM) {
        await pollMatchedRules();
      } else if (alarm.name === FILTER_UPDATE_ALARM) {
        if (settings.autoUpdateFilters && settings.subscriptions.some((s) => s.enabled)) {
          await updateFilters();
        }
      } else if (alarm.name === UPDATE_CHECK_ALARM) {
        await checkForUpdates(false);
      }
    })
    .catch((error) => console.warn('DinoBlock: alarm handler failed', error));
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureInit().catch((error) => console.error('DinoBlock: install init failed', error));
});

chrome.runtime.onStartup.addListener(() => {
  void ensureInit()
    .then(async () => {
      await ensureAlarms();
      if (!settings.startupEnabled && settings.enabled) {
        const result = await applySettings({ ...settings, enabled: false });
        if (!result.ok) console.warn('DinoBlock: startup preference could not be applied', result.error);
      }
      maybeAutoCheckUpdates();
    })
    .catch((error) => console.error('DinoBlock: startup init failed', error));
});

if (chrome.runtime.onSuspend) {
  chrome.runtime.onSuspend.addListener(() => {
    void persistStatsNow().catch(() => undefined);
  });
}

// Start loading immediately so the first event or popup open is fast.
void ensureInit().catch((error) => console.error('DinoBlock: init failed', error));

// Keep the exported helper referenced for tests and future diagnostics.
export { statsTotal };

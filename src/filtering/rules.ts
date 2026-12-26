import { domainMatches, normalizeDomain } from '../core/domain';
import { FILTER_DATA, disabledNetworkCategories, filterConditionFor, type FilterCategory } from './domains';
import { ALL_RESOURCE_TYPES, SUBRESOURCE_TYPES, compileCustomRules, ruleKey, subscriptionCategoryToRuleCategory } from './parser';
import { REMOVABLE_TRACKING_PARAMS, trackingParamUrlFilters } from '../core/query-cleaning';
import type {
  DnrResourceType,
  DnrRule,
  FilterData,
  FilterEntry,
  RuleCategory,
  Settings,
  SiteOverride,
  SubscriptionCacheEntry,
} from '../core/types';

export const STATIC_RULESET_IDS = ['ads', 'popups', 'privacy', 'email', 'livechat', 'consent', 'youtube'] as const;
export type StaticRulesetId = (typeof STATIC_RULESET_IDS)[number];

export const RULESET_CATEGORY: Record<StaticRulesetId, RuleCategory> = {
  ads: 'ads',
  popups: 'ads',
  privacy: 'trackers',
  email: 'trackers',
  livechat: 'trackers',
  consent: 'trackers',
  youtube: 'youtube',
};

export const DYNAMIC_RULE_LIMIT = 30_000;
export const STATIC_RULE_LIMIT = 30_000;
export const MAX_SUBSCRIPTION_RULES = 6000;
export const MAX_CUSTOM_NETWORK_RULES = 5000;
export const MAX_SITE_CATEGORY_OVERRIDES = 30;
export const MAX_SITE_ALLOW_RULES = 100;

export const DYNAMIC_ID_RANGES = {
  gpc: { start: 9_000, end: 9_099 },
  referrer: { start: 9_100, end: 9_199 },
  queryCleaning: { start: 9_200, end: 9_299 },
  custom: { start: 10_000, end: 19_999 },
  siteAllow: { start: 20_000, end: 20_999 },
  siteCategory: { start: 21_000, end: 29_999 },
  subscription: { start: 30_000, end: 59_999 },
  siteCategoryStride: 300,
} as const;

const VALID_RESOURCE_TYPES = new Set<string>(ALL_RESOURCE_TYPES);
const VALID_ACTION_TYPES = new Set(['block', 'allow', 'allowAllRequests', 'upgradeScheme', 'modifyHeaders', 'redirect']);
const RULE_DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export interface StaticRuleSets {
  ads: DnrRule[];
  popups: DnrRule[];
  privacy: DnrRule[];
  email: DnrRule[];
  livechat: DnrRule[];
  consent: DnrRule[];
  youtube: DnrRule[];
}

function buildRulesForEntries(
  entries: FilterEntry[],
  category: FilterCategory,
  priority: number,
): DnrRule[] {
  const rules: DnrRule[] = [];
  let id = 1;
  for (const entry of entries) {
    const isPopup = category === 'popups';
    const isYoutube = category === 'youtube';
    const condition: DnrRule['condition'] = {
      ...filterConditionFor(entry),
      resourceTypes: entry.resourceTypes?.length
        ? [...entry.resourceTypes]
        : isPopup
          ? ['main_frame', ...SUBRESOURCE_TYPES]
          : [...SUBRESOURCE_TYPES],
    };
    if (entry.domainType) condition.domainType = entry.domainType;
    if (isYoutube) {
      // Only YouTube pages need these rules. The site category override can allow them for one site.
      condition.initiatorDomains = ['youtube.com', 'youtu.be', 'youtube-nocookie.com'];
    }
    rules.push({
      id: id++,
      priority: priority,
      action: { type: 'block' },
      condition,
    });
  }
  return rules;
}

/** Build the bundled static rulesets from the curated domain data. */
export function generateStaticRuleSets(data: FilterData = FILTER_DATA): StaticRuleSets {
  return {
    ads: buildRulesForEntries(data.ads, 'ads', 1),
    popups: buildRulesForEntries(data.popups, 'popups', 1),
    privacy: buildRulesForEntries(data.privacy, 'privacy', 1),
    email: buildRulesForEntries(data.email, 'email', 1),
    livechat: buildRulesForEntries(data.livechat, 'livechat', 1),
    consent: buildRulesForEntries(data.consent, 'consent', 1),
    youtube: buildRulesForEntries(data.youtube, 'youtube', 2),
  };
}

export interface RuleValidationOptions {
  maxRules?: number;
  expectedRuleset?: StaticRulesetId;
}

export interface RuleValidationResult {
  ok: boolean;
  errors: string[];
}

function validateDomainList(value: unknown, field: string, errors: string[]): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${field} must be a non-empty array when present.`);
    return;
  }
  for (const domain of value) {
    if (typeof domain !== 'string' || !RULE_DOMAIN_RE.test(domain)) {
      errors.push(`${field} has an invalid domain: ${String(domain)}`);
    }
  }
}

export function validateDnrRule(rule: unknown, index = 0): string[] {
  const errors: string[] = [];
  const prefix = `rule[${index}]`;
  if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) return [`${prefix} is not an object.`];
  const r = rule as Record<string, unknown>;

  if (!Number.isInteger(r.id) || (r.id as number) < 1 || (r.id as number) > 2_147_483_647) {
    errors.push(`${prefix}.id must be a positive 32-bit integer.`);
  }
  if (!Number.isInteger(r.priority) || (r.priority as number) < 1 || (r.priority as number) > 2_147_483_647) {
    errors.push(`${prefix}.priority must be a positive 32-bit integer.`);
  }

  const action = r.action as Record<string, unknown> | undefined;
  if (!action || typeof action !== 'object') {
    errors.push(`${prefix}.action is missing.`);
  } else if (typeof action.type !== 'string' || !VALID_ACTION_TYPES.has(action.type)) {
    errors.push(`${prefix}.action.type is not supported.`);
  } else if (action.type === 'allowAllRequests') {
    // allowAllRequests only supports main_frame and sub_frame conditions.
    const cond = r.condition as Record<string, unknown> | undefined;
    const types = cond?.resourceTypes;
    if (!Array.isArray(types) || types.length === 0 || types.some((t) => t !== 'main_frame' && t !== 'sub_frame')) {
      errors.push(`${prefix} allowAllRequests needs only main_frame/sub_frame resource types.`);
    }
  } else if (action.type === 'redirect') {
    const redirect = action.redirect as Record<string, unknown> | undefined;
    if (!redirect || typeof redirect !== 'object' || Array.isArray(redirect)) {
      errors.push(`${prefix}.action.redirect is missing.`);
    } else {
      const forms = ['url', 'extensionPath', 'regexSubstitution', 'transform'].filter((key) => redirect[key] !== undefined);
      if (forms.length !== 1) {
        errors.push(`${prefix}.action.redirect needs exactly one redirect form.`);
      }
      if (redirect.url !== undefined && (typeof redirect.url !== 'string' || !/^https?:\/\//i.test(redirect.url))) {
        errors.push(`${prefix}.action.redirect.url must be an http(s) URL.`);
      }
      if (redirect.extensionPath !== undefined && (typeof redirect.extensionPath !== 'string' || !redirect.extensionPath.startsWith('/'))) {
        errors.push(`${prefix}.action.redirect.extensionPath must start with a slash.`);
      }
      if (redirect.regexSubstitution !== undefined && typeof redirect.regexSubstitution !== 'string') {
        errors.push(`${prefix}.action.redirect.regexSubstitution must be a string.`);
      }
      if (redirect.transform !== undefined) {
        const transform = redirect.transform as Record<string, unknown>;
        if (!transform || typeof transform !== 'object' || Array.isArray(transform)) {
          errors.push(`${prefix}.action.redirect.transform must be an object.`);
        } else {
          for (const field of ['scheme', 'host', 'port', 'path', 'query', 'fragment', 'username', 'password'] as const) {
            if (transform[field] !== undefined && typeof transform[field] !== 'string') {
              errors.push(`${prefix}.action.redirect.transform.${field} must be a string.`);
            }
          }
          if (transform.query !== undefined && transform.queryTransform !== undefined) {
            errors.push(`${prefix}.action.redirect.transform cannot use query and queryTransform together.`);
          }
          if (transform.queryTransform !== undefined) {
            const queryTransform = transform.queryTransform as Record<string, unknown>;
            if (!queryTransform || typeof queryTransform !== 'object' || Array.isArray(queryTransform)) {
              errors.push(`${prefix}.action.redirect.transform.queryTransform must be an object.`);
            } else {
              if (queryTransform.removeParams !== undefined) {
                if (!Array.isArray(queryTransform.removeParams) || queryTransform.removeParams.length === 0) {
                  errors.push(`${prefix}.action.redirect.transform.queryTransform.removeParams must be a non-empty array.`);
                } else {
                  for (const param of queryTransform.removeParams) {
                    if (typeof param !== 'string' || !/^[A-Za-z0-9_.-]{1,80}$/.test(param)) {
                      errors.push(`${prefix}.action.redirect.transform.queryTransform.removeParams has an invalid key.`);
                    }
                  }
                }
              }
              if (queryTransform.addOrReplaceParams !== undefined) {
                if (!Array.isArray(queryTransform.addOrReplaceParams)) {
                  errors.push(`${prefix}.action.redirect.transform.queryTransform.addOrReplaceParams must be an array.`);
                } else {
                  for (const item of queryTransform.addOrReplaceParams) {
                    if (typeof item !== 'object' || item === null || typeof (item as Record<string, unknown>).key !== 'string' || typeof (item as Record<string, unknown>).value !== 'string') {
                      errors.push(`${prefix}.action.redirect.transform.queryTransform.addOrReplaceParams has an invalid entry.`);
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  } else if (action.type === 'modifyHeaders') {
    const validateHeaders = (headers: unknown, field: string, requireValue: boolean) => {
      if (!Array.isArray(headers) || headers.length === 0) {
        errors.push(`${prefix}.action.${field} must be a non-empty array.`);
        return;
      }
      for (const item of headers) {
        if (typeof item !== 'object' || item === null) {
          errors.push(`${prefix}.action.${field} has an invalid entry.`);
          continue;
        }
        const h = item as Record<string, unknown>;
        if (typeof h.header !== 'string' || !h.header.trim() || /[\u0000-\u001f\u007f]/.test(h.header)) {
          errors.push(`${prefix}.action.${field} has an invalid header name.`);
        }
        if (h.operation !== 'append' && h.operation !== 'set' && h.operation !== 'remove') {
          errors.push(`${prefix}.action.${field} has an invalid operation.`);
        }
        if (requireValue && h.operation !== 'remove' && typeof h.value !== 'string') {
          errors.push(`${prefix}.action.${field} needs a string value.`);
        }
      }
    };
    if (action.requestHeaders === undefined && action.responseHeaders === undefined) {
      errors.push(`${prefix} modifyHeaders needs requestHeaders or responseHeaders.`);
    }
    if (action.requestHeaders !== undefined) validateHeaders(action.requestHeaders, 'requestHeaders', true);
    if (action.responseHeaders !== undefined) validateHeaders(action.responseHeaders, 'responseHeaders', true);
  }

  const condition = r.condition as Record<string, unknown> | undefined;
  if (!condition || typeof condition !== 'object') {
    errors.push(`${prefix}.condition is missing.`);
    return errors;
  }

  const hasUrlFilter = typeof condition.urlFilter === 'string';
  const hasRegexFilter = typeof condition.regexFilter === 'string';
  if (!hasUrlFilter && !hasRegexFilter) errors.push(`${prefix}.condition needs urlFilter or regexFilter.`);
  if (hasUrlFilter && hasRegexFilter) errors.push(`${prefix}.condition cannot use both urlFilter and regexFilter.`);
  if (hasUrlFilter) {
    const filter = condition.urlFilter as string;
    if (!filter || filter.length > 2000 || /\s/.test(filter)) {
      errors.push(`${prefix}.condition.urlFilter is empty, too long, or contains whitespace.`);
    }
  }
  if (hasRegexFilter) {
    const regex = condition.regexFilter as string;
    if (!regex || regex.length > 1000) errors.push(`${prefix}.condition.regexFilter is invalid.`);
    try {
      new RegExp(regex);
    } catch {
      errors.push(`${prefix}.condition.regexFilter does not compile.`);
    }
  }

  for (const field of ['resourceTypes', 'excludedResourceTypes'] as const) {
    const value = condition[field];
    if (value === undefined) continue;
    if (!Array.isArray(value) || value.length === 0) {
      errors.push(`${prefix}.condition.${field} must be a non-empty array.`);
      continue;
    }
    for (const type of value) {
      if (typeof type !== 'string' || !VALID_RESOURCE_TYPES.has(type)) {
        errors.push(`${prefix}.condition.${field} has an invalid resource type: ${String(type)}`);
      }
    }
  }
  if (!condition.resourceTypes && !condition.excludedResourceTypes) {
    errors.push(`${prefix}.condition must limit resource types.`);
  }
  if (condition.domainType !== undefined && condition.domainType !== 'firstParty' && condition.domainType !== 'thirdParty') {
    errors.push(`${prefix}.condition.domainType must be firstParty or thirdParty.`);
  }
  for (const field of ['initiatorDomains', 'excludedInitiatorDomains', 'requestDomains', 'excludedRequestDomains'] as const) {
    validateDomainList(condition[field], `${prefix}.condition.${field}`, errors);
  }
  if (condition.isUrlFilterCaseSensitive !== undefined && typeof condition.isUrlFilterCaseSensitive !== 'boolean') {
    errors.push(`${prefix}.condition.isUrlFilterCaseSensitive must be a boolean.`);
  }
  return errors;
}

export function validateRuleSet(rules: unknown, options: RuleValidationOptions = {}): RuleValidationResult {
  const { maxRules = STATIC_RULE_LIMIT } = options;
  const errors: string[] = [];
  if (!Array.isArray(rules)) return { ok: false, errors: ['Ruleset must be an array.'] };
  if (rules.length > maxRules) errors.push(`Ruleset has ${rules.length} rules; the limit is ${maxRules}.`);
  const ids = new Set<number>();
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i] as Record<string, unknown>;
    const ruleErrors = validateDnrRule(rule, i);
    errors.push(...ruleErrors);
    if (ruleErrors.length) continue;
    const id = rule.id as number;
    if (ids.has(id)) errors.push(`Duplicate rule id: ${id}`);
    ids.add(id);
  }
  return { ok: errors.length === 0, errors };
}

/** Remove duplicate rules by action + condition. The first rule wins. */
export function dedupeRules<T extends Pick<DnrRule, 'action' | 'condition'>>(rules: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const rule of rules) {
    const key = ruleKey(rule);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(rule);
  }
  return out;
}

export function enabledStaticRulesets(settings: Settings): StaticRulesetId[] {
  if (!settings.enabled) return [];
  const ids: StaticRulesetId[] = [];
  if (settings.ads.enabled && settings.ads.categories.display) ids.push('ads');
  if (settings.ads.enabled && settings.ads.categories.popups) ids.push('popups');
  if (settings.privacy.enabled) {
    ids.push('privacy');
    if (settings.privacy.emailTracking) ids.push('email');
    if (settings.privacy.liveChat) ids.push('livechat');
    if (settings.privacy.consentManagers) ids.push('consent');
  }
  if (settings.youtube.enabled && settings.youtube.blockAdRequests) ids.push('youtube');
  return ids;
}

export interface DynamicBuildInput {
  settings: Settings;
  subscriptionCache: Record<string, SubscriptionCacheEntry>;
}

export interface DynamicBuildResult {
  rules: DnrRule[];
  ruleMeta: Record<string, RuleCategory>;
  customRuleCount: number;
  subscriptionRuleCount: number;
  siteAllowRuleCount: number;
  siteCategoryAllowRuleCount: number;
  truncated: boolean;
}

/**
 * Build all dynamic rules: site allowlists, per-site category allows, custom rules, and subscriptions.
 * IDs come from fixed ranges so a matched rule can be mapped back to a real category for statistics.
 */
export function buildDynamicRules(input: DynamicBuildInput): DynamicBuildResult {
  const { settings, subscriptionCache } = input;
  const rules: DnrRule[] = [];
  const ruleMeta: Record<string, RuleCategory> = {};
  const seen = new Set<string>();
  let truncated = false;

  if (!settings.enabled) {
    return {
      rules,
      ruleMeta,
      customRuleCount: 0,
      subscriptionRuleCount: 0,
      siteAllowRuleCount: 0,
      siteCategoryAllowRuleCount: 0,
      truncated: false,
    };
  }

  const addRule = (rule: DnrRule, meta?: RuleCategory): boolean => {
    const key = ruleKey(rule);
    if (seen.has(key)) return false;
    seen.add(key);
    rules.push(rule);
    if (meta && rule.action.type === 'block') ruleMeta[String(rule.id)] = meta;
    return true;
  };

  // 1. Whole-site allowlists. allowAllRequests ignores all network rules for that document.
  const siteEntries = Object.entries(settings.siteOverrides).sort(([a], [b]) => a.localeCompare(b));
  let siteAllowCount = 0;
  for (const [domain, override] of siteEntries) {
    if (override.enabled !== false) continue;
    if (siteAllowCount >= MAX_SITE_ALLOW_RULES) {
      truncated = true;
      break;
    }
    const id = DYNAMIC_ID_RANGES.siteAllow.start + siteAllowCount;
    addRule({
      id,
      priority: 1000,
      action: { type: 'allowAllRequests' },
      condition: { urlFilter: `||${domain}^`, resourceTypes: ['main_frame'] },
    });
    siteAllowCount += 1;
  }

  // 1b. Global Privacy Control HTTP header. Chrome applies it when the user grants host access.
  if (settings.gpc.enabled) {
    addRule({
      id: DYNAMIC_ID_RANGES.gpc.start,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'Sec-GPC', operation: 'set', value: '1' }],
      },
      condition: { urlFilter: '*', resourceTypes: [...ALL_RESOURCE_TYPES] },
    });
  }

  // 1b2. Optional cross-site referrer trimming. Removes the Referer header on third-party
  // subresource requests. Site exceptions and paused sites keep their Referer.
  if (settings.referrer.trimCrossSite) {
    const excluded = Object.entries(settings.siteOverrides)
      .filter(([, override]) => override.enabled === false || override.referrer === false)
      .map(([domain]) => domain)
      .sort();
    const condition: DnrRule['condition'] = {
      urlFilter: '*',
      domainType: 'thirdParty',
      resourceTypes: [...SUBRESOURCE_TYPES],
    };
    if (excluded.length) condition.excludedInitiatorDomains = excluded;
    addRule({
      id: DYNAMIC_ID_RANGES.referrer.start,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'Referer', operation: 'remove' }],
      },
      condition,
    });
  }

  // 1c. Optional tracking query parameter removal. Redirects need host access; Chrome only
  // applies this rule when the user granted the optional HTTP(S) host permission.
  if (settings.queryCleaning.enabled) {
    const excluded = Object.entries(settings.siteOverrides)
      .filter(([, override]) => override.enabled === false || override.queryCleaning === false)
      .map(([domain]) => domain)
      .sort();
    let queryRuleIndex = 0;
    for (const urlFilter of trackingParamUrlFilters()) {
      const id = DYNAMIC_ID_RANGES.queryCleaning.start + queryRuleIndex;
      if (id > DYNAMIC_ID_RANGES.queryCleaning.end) {
        truncated = true;
        break;
      }
      const condition: DnrRule['condition'] = {
        urlFilter,
        resourceTypes: ['main_frame'],
      };
      if (excluded.length) condition.excludedRequestDomains = excluded;
      if (
        addRule({
          id,
          priority: 10,
          action: {
            type: 'redirect',
            redirect: { transform: { queryTransform: { removeParams: [...REMOVABLE_TRACKING_PARAMS] } } },
          },
          condition,
        })
      ) {
        queryRuleIndex += 1;
      }
    }
  }

  // 2. Per-site category allow rules (best effort for network categories).
  let siteCategoryCount = 0;
  let siteIndex = 0;
  for (const [domain, rawOverride] of siteEntries) {
    if (rawOverride.enabled === false) continue;
    const override: SiteOverride = rawOverride;
    const disabled = disabledNetworkCategories(override);
    if (disabled.length === 0) continue;
    if (siteIndex >= MAX_SITE_CATEGORY_OVERRIDES) {
      truncated = true;
      break;
    }
    let localIndex = 0;
    const base = DYNAMIC_ID_RANGES.siteCategory.start + siteIndex * DYNAMIC_ID_RANGES.siteCategoryStride;
    for (const category of disabled) {
      const entries = FILTER_DATA[category];
      for (const entry of entries) {
        if (localIndex >= DYNAMIC_ID_RANGES.siteCategoryStride) {
          truncated = true;
          break;
        }
        const rule: DnrRule = {
          id: base + localIndex,
          priority: 500,
          action: { type: 'allow' },
          condition: {
            ...filterConditionFor(entry),
            initiatorDomains: [domain],
            resourceTypes: category === 'popups' ? ['main_frame', ...SUBRESOURCE_TYPES] : [...SUBRESOURCE_TYPES],
          },
        };
        if (addRule(rule)) {
          localIndex += 1;
          siteCategoryCount += 1;
        }
      }
      if (localIndex >= DYNAMIC_ID_RANGES.siteCategoryStride) break;
    }
    siteIndex += 1;
  }

  // 3. User custom network rules. Cosmetic rules are applied by the content script.
  const custom = compileCustomRules(settings.customRules, DYNAMIC_ID_RANGES.custom.start, MAX_CUSTOM_NETWORK_RULES);
  let customRuleCount = 0;
  for (const rule of custom.networkRules) {
    if (addRule(rule, 'ads')) customRuleCount += 1;
  }

  // 4. Enabled subscription rules from the validated local cache.
  let subscriptionRuleCount = 0;
  for (const subscription of settings.subscriptions) {
    if (!subscription.enabled) continue;
    const cache = subscriptionCache[subscription.id];
    if (!cache || !Array.isArray(cache.rules)) continue;
    const category = subscriptionCategoryToRuleCategory(subscription.category);
    for (const cachedRule of cache.rules) {
      if (subscriptionRuleCount >= MAX_SUBSCRIPTION_RULES) {
        truncated = true;
        break;
      }
      if (subscriptionRuleCount >= DYNAMIC_ID_RANGES.subscription.end - DYNAMIC_ID_RANGES.subscription.start) {
        truncated = true;
        break;
      }
      // Re-number subscription rules so multiple subscriptions can never collide.
      const rule: DnrRule = {
        ...cachedRule,
        id: DYNAMIC_ID_RANGES.subscription.start + subscriptionRuleCount,
      };
      if (addRule(rule, category)) subscriptionRuleCount += 1;
    }
    if (truncated && subscriptionRuleCount >= MAX_SUBSCRIPTION_RULES) break;
  }

  if (rules.length > DYNAMIC_RULE_LIMIT) {
    rules.length = DYNAMIC_RULE_LIMIT;
    truncated = true;
  }

  return {
    rules,
    ruleMeta,
    customRuleCount,
    subscriptionRuleCount,
    siteAllowRuleCount: siteAllowCount,
    siteCategoryAllowRuleCount: siteCategoryCount,
    truncated,
  };
}

/** Normalize and validate a site domain before storing an override. */
export function validOverrideDomain(input: string): string | null {
  return normalizeDomain(input);
}

export function overrideMatches(host: string, overrideDomain: string): boolean {
  return domainMatches(host, overrideDomain);
}

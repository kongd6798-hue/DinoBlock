import { normalizeDomain } from '../core/domain';
import type {
  CompileResult,
  CosmeticRule,
  CustomRuleReport,
  DnrResourceType,
  DnrRule,
  DnrRuleCondition,
  RuleCategory,
  SubscriptionCategory,
} from '../core/types';

export const SUBRESOURCE_TYPES: DnrResourceType[] = [
  'script',
  'image',
  'xmlhttprequest',
  'sub_frame',
  'stylesheet',
  'font',
  'media',
  'websocket',
  'ping',
  'other',
  'object',
  'csp_report',
];

export const ALL_RESOURCE_TYPES: DnrResourceType[] = ['main_frame', ...SUBRESOURCE_TYPES];

const TYPE_OPTION_MAP: Record<string, DnrResourceType> = {
  script: 'script',
  image: 'image',
  stylesheet: 'stylesheet',
  css: 'stylesheet',
  xmlhttprequest: 'xmlhttprequest',
  xhr: 'xmlhttprequest',
  subdocument: 'sub_frame',
  sub_frame: 'sub_frame',
  media: 'media',
  font: 'font',
  object: 'object',
  ping: 'ping',
  websocket: 'websocket',
  other: 'other',
  document: 'main_frame',
  doc: 'main_frame',
  popup: 'main_frame',
};

const UNSUPPORTED_OPTIONS = new Set([
  'badfilter',
  'redirect',
  'redirect-rule',
  'removeparam',
  'csp',
  'inline-script',
  'inline-font',
  'generichide',
  'ghide',
  'elemhide',
  'ehide',
  'genericblock',
  'specifichide',
  'shide',
  'jsinject',
  'webrtc',
  'cookies',
  'header',
  'permissions',
  'urltransform',
  'rewrite',
  'empty',
  'mp4',
  'all',
  'network',
  'extension',
]);

const HOST_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

export interface ParsedNetworkRule {
  action: 'block' | 'allow';
  priority: number;
  condition: DnrRuleCondition;
}

export type NetworkLineResult =
  | { kind: 'rule'; rule: ParsedNetworkRule }
  | { kind: 'cosmetic' }
  | { kind: 'comment' }
  | { kind: 'unsupported'; reason: string };

function isCosmeticLine(line: string): boolean {
  return /#@?#|\$#@?\$|#\?#|#\$#/.test(line);
}

function cleanDomainOption(value: string): string | null {
  const v = value.trim().toLowerCase().replace(/^\*\./, '');
  if (!v) return null;
  if (IPV4_RE.test(v)) return v;
  // ABP domain options use bare hostnames, including parent domains.
  if (HOST_RE.test(v)) return v;
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(v)) return v;
  return null;
}

function parseOptions(
  options: string[],
  condition: DnrRuleCondition,
  flags: { important: boolean; exception: boolean },
): string | null {
  const positiveTypes: DnrResourceType[] = [];
  const negativeTypes: DnrResourceType[] = [];
  let hasDomainType = false;
  let hasTypes = false;

  for (const rawOption of options) {
    const option = rawOption.trim();
    if (!option) continue;
    const lower = option.toLowerCase();
    const negated = lower.startsWith('~');
    const name = negated ? lower.slice(1) : lower;

    if (name === 'third-party') {
      if (hasDomainType) return 'conflicting domain options';
      condition.domainType = negated ? 'firstParty' : 'thirdParty';
      hasDomainType = true;
      continue;
    }
    if (name === 'match-case') {
      condition.isUrlFilterCaseSensitive = true;
      continue;
    }
    if (name === 'important') {
      flags.important = true;
      continue;
    }
    if (name.startsWith('domain=')) {
      if (condition.initiatorDomains || condition.excludedInitiatorDomains) return 'duplicate domain option';
      const include: string[] = [];
      const exclude: string[] = [];
      for (const part of option.slice(option.indexOf('=') + 1).split('|')) {
        const excluded = part.startsWith('~');
        const domain = cleanDomainOption(excluded ? part.slice(1) : part);
        if (!domain) return `invalid domain option: ${part}`;
        (excluded ? exclude : include).push(domain);
      }
      if (include.length) condition.initiatorDomains = include;
      if (exclude.length) condition.excludedInitiatorDomains = exclude;
      continue;
    }
    if (UNSUPPORTED_OPTIONS.has(name)) return `unsupported option: ${name}`;
    const mapped = TYPE_OPTION_MAP[name];
    if (mapped) {
      hasTypes = true;
      (negated ? negativeTypes : positiveTypes).push(mapped);
      continue;
    }
    return `unsupported option: ${name}`;
  }

  if (hasTypes) {
    if (positiveTypes.length) condition.resourceTypes = [...new Set(positiveTypes)];
    if (negativeTypes.length) condition.excludedResourceTypes = [...new Set(negativeTypes)];
  } else {
    condition.resourceTypes = [...SUBRESOURCE_TYPES];
  }
  return null;
}

function normalizePattern(pattern: string): string | null {
  const p = pattern.trim();
  if (!p || p.length > 2000) return null;
  if (/[\s<>"'`\\]/.test(p)) return null;
  if (p.startsWith('/') && p.endsWith('/') && p.length > 1) return null; // regex rules are not converted
  if (/^[a-z][a-z0-9+.-]*:/i.test(p)) return null; // schemes are handled by DNR, not raw ABP filters
  if (p === '*') return '*';
  if (p.startsWith('||')) {
    const host = p.slice(2).split(/[\^/*?]/, 1)[0] ?? '';
    if (!host || (!HOST_RE.test(host) && !IPV4_RE.test(host))) return null;
    return p;
  }
  if (p.startsWith('|')) {
    if (!/^\|https?:\/\//i.test(p)) return null;
    return p;
  }
  // Bare domain, optionally followed by a path.
  const slash = p.indexOf('/');
  const host = (slash === -1 ? p : p.slice(0, slash)).replace(/^\*\./, '');
  if (!HOST_RE.test(host) && !IPV4_RE.test(host)) return null;
  return `||${p}`;
}

/** Convert one Adblock Plus style network line into a declarativeNetRequest-compatible rule shape. */
export function parseNetworkLine(rawLine: string): NetworkLineResult {
  const line = rawLine.trim();
  if (!line) return { kind: 'comment' };
  if (line.startsWith('!')) return { kind: 'comment' };
  if (line.startsWith('[') && line.endsWith(']')) return { kind: 'comment' };
  if (isCosmeticLine(line)) return { kind: 'cosmetic' };

  const exception = line.startsWith('@@');
  let body = exception ? line.slice(2) : line;

  let optionPart: string | null = null;
  const dollar = body.lastIndexOf('$');
  if (dollar > 0) {
    optionPart = body.slice(dollar + 1);
    body = body.slice(0, dollar);
  }

  const urlFilter = normalizePattern(body);
  if (!urlFilter) return { kind: 'unsupported', reason: 'pattern is not compatible with declarativeNetRequest' };

  const condition: DnrRuleCondition = { urlFilter };
  const flags = { important: false, exception };
  if (optionPart) {
    const error = parseOptions(optionPart.split(','), condition, flags);
    if (error) return { kind: 'unsupported', reason: error };
  }

  let priority = exception ? 2 : 1;
  if (flags.important) priority = exception ? 4 : 3;

  return { kind: 'rule', rule: { action: exception ? 'allow' : 'block', priority, condition } };
}

function toDnrRule(parsed: ParsedNetworkRule, id: number): DnrRule {
  return { id, priority: parsed.priority, action: { type: parsed.action }, condition: parsed.condition };
}

export function ruleKey(rule: Pick<DnrRule, 'action' | 'condition'>): string {
  return JSON.stringify({ action: rule.action, condition: rule.condition });
}

export interface ParsedList {
  rules: DnrRule[];
  unsupportedCount: number;
  cosmeticCount: number;
  truncated: boolean;
  seen: Set<string>;
}

/**
 * Parse an Adblock Plus compatible network list into DNR rules.
 * Cosmetic rules and options without a DNR equivalent are counted as unsupported.
 */
export function parseAbpList(
  text: string,
  category: SubscriptionCategory,
  baseId: number,
  maxRules: number,
): ParsedList {
  void category;
  const rules: DnrRule[] = [];
  const seen = new Set<string>();
  let unsupportedCount = 0;
  let cosmeticCount = 0;
  let truncated = false;
  let nextId = baseId;

  for (const rawLine of text.split(/\r?\n/)) {
    const result = parseNetworkLine(rawLine);
    if (result.kind === 'comment') continue;
    if (result.kind === 'cosmetic') {
      cosmeticCount += 1;
      continue;
    }
    if (result.kind === 'unsupported') {
      unsupportedCount += 1;
      continue;
    }
    const key = ruleKey({ action: { type: result.rule.action }, condition: result.rule.condition });
    if (seen.has(key)) continue;
    if (rules.length >= maxRules) {
      truncated = true;
      break;
    }
    seen.add(key);
    rules.push(toDnrRule(result.rule, nextId++));
  }
  return { rules, unsupportedCount, cosmeticCount, truncated, seen };
}

export function isSafeSelector(selector: string): boolean {
  if (!selector || selector.length > 500) return false;
  if (/[\u0000-\u001f\u007f]/.test(selector)) return false;
  if (/[{}]/.test(selector)) return false;
  if (/<\/|@import|javascript:|expression\s*\(|behavior\s*:/i.test(selector)) return false;
  return true;
}

function parseCosmeticDomains(domainPart: string): { domains: string[]; excludeDomains: string[] } | null {
  const domains: string[] = [];
  const excludeDomains: string[] = [];
  if (!domainPart) return { domains, excludeDomains };
  for (const raw of domainPart.split(',')) {
    const part = raw.trim().toLowerCase();
    if (!part) continue;
    const excluded = part.startsWith('~');
    const normalized = normalizeDomain(excluded ? part.slice(1) : part);
    if (!normalized) return null;
    (excluded ? excludeDomains : domains).push(normalized);
  }
  return { domains, excludeDomains };
}

/** Extract custom cosmetic hide and exception rules. Unsupported lines are reported, never executed. */
export function extractCosmeticRules(text: string): {
  hide: CosmeticRule[];
  exceptions: CosmeticRule[];
  unsupported: string[];
} {
  const hide: CosmeticRule[] = [];
  const exceptions: CosmeticRule[] = [];
  const unsupported: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('!')) continue;
    const exceptionMatch = line.match(/^([^#]*)#@#(.+)$/);
    const hideMatch = exceptionMatch ? null : line.match(/^([^#]*)#@?#(.+)$/);
    if (!exceptionMatch && !hideMatch) continue;
    const domainPart = (exceptionMatch?.[1] ?? hideMatch?.[1] ?? '').trim();
    const selector = (exceptionMatch?.[2] ?? hideMatch?.[2] ?? '').trim();
    if (/#[?$]?[$?]?/.test(line) && !hideMatch && !exceptionMatch) {
      unsupported.push(line);
      continue;
    }
    if (/[?$]/.test(domainPart) || line.includes('#?#')) {
      unsupported.push(line);
      continue;
    }
    const parsedDomains = parseCosmeticDomains(domainPart);
    if (!parsedDomains || !isSafeSelector(selector)) {
      unsupported.push(line);
      continue;
    }
    const rule: CosmeticRule = { selector, ...parsedDomains };
    (exceptionMatch ? exceptions : hide).push(rule);
  }
  return { hide, exceptions, unsupported };
}

/** Compile the user's custom rules text into network DNR rules and cosmetic rules. */
export function compileCustomRules(text: string, baseId = 10000, maxRules = 5000): CompileResult {
  const networkRules: DnrRule[] = [];
  const seen = new Set<string>();
  const errors: string[] = [];
  const unsupportedLines: string[] = [];
  let supported = 0;
  let unsupported = 0;
  let exceptions = 0;
  let nextId = baseId;
  let truncated = false;

  const cosmetic = extractCosmeticRules(text);
  for (const line of cosmetic.unsupported) {
    unsupported += 1;
    unsupportedLines.push(line);
  }

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i] ?? '';
    const line = rawLine.trim();
    if (!line || line.startsWith('!') || (line.startsWith('[') && line.endsWith(']'))) continue;
    if (/#@?#|\$#@?\$|#\?#/.test(line)) continue; // handled by extractCosmeticRules

    const result = parseNetworkLine(line);
    if (result.kind === 'comment' || result.kind === 'cosmetic') continue;
    if (result.kind === 'unsupported') {
      unsupported += 1;
      unsupportedLines.push(line);
      if (unsupportedLines.length <= 50) errors.push(`Line ${i + 1}: ${result.reason}`);
      continue;
    }
    const key = ruleKey({ action: { type: result.rule.action }, condition: result.rule.condition });
    if (seen.has(key)) continue;
    if (networkRules.length >= maxRules) {
      truncated = true;
      errors.push(`Custom network rules are limited to ${maxRules} entries. Extra rules were ignored.`);
      break;
    }
    seen.add(key);
    networkRules.push(toDnrRule(result.rule, nextId++));
    supported += 1;
    if (result.rule.action === 'allow') exceptions += 1;
  }

  const report: CustomRuleReport = {
    supported,
    unsupported,
    cosmetic: cosmetic.hide.length + cosmetic.exceptions.length,
    exceptions,
    errors,
    unsupportedLines: unsupportedLines.slice(0, 50),
  };
  return {
    networkRules,
    cosmeticHide: cosmetic.hide,
    cosmeticExceptions: cosmetic.exceptions,
    report,
  };
}

export function subscriptionCategoryToRuleCategory(category: SubscriptionCategory): RuleCategory {
  if (category === 'privacy') return 'trackers';
  if (category === 'distractions') return 'distractions';
  return 'ads';
}

export type Theme = 'system' | 'dark' | 'light';
export type Language = 'auto' | 'en' | 'it';
export type CookieMode = 'auto' | 'manual' | 'disabled';
export type UpdateChannel = 'stable' | 'development';

export type AdCategory = 'display' | 'popups' | 'sponsored';
export type DistractionCategory = 'newsletter' | 'popups' | 'social' | 'promos' | 'notifications';

export interface SiteOverride {
  enabled?: boolean;
  ads?: boolean;
  youtube?: boolean;
  cookies?: boolean;
  distractions?: boolean;
  privacy?: boolean;
  fingerprinting?: boolean;
  scriptlets?: boolean;
  queryCleaning?: boolean;
  detectionResistance?: boolean;
  referrer?: boolean;
}

export type SubscriptionCategory = 'ads' | 'privacy' | 'distractions';

export interface Subscription {
  id: string;
  name: string;
  url: string;
  category: SubscriptionCategory;
  enabled: boolean;
  builtin: boolean;
  license: string;
}

export interface Settings {
  schemaVersion: 1;
  enabled: boolean;
  startupEnabled: boolean;
  theme: Theme;
  language: Language;
  ads: {
    enabled: boolean;
    categories: Record<AdCategory, boolean>;
  };
  youtube: {
    enabled: boolean;
    blockAdRequests: boolean;
    hideAdSlots: boolean;
    autoSkip: boolean;
  };
  cookies: {
    mode: CookieMode;
  };
  distractions: {
    enabled: boolean;
    newsletter: boolean;
    popups: boolean;
    social: boolean;
    promos: boolean;
    notifications: boolean;
  };
  privacy: {
    enabled: boolean;
    emailTracking: boolean;
    liveChat: boolean;
    consentManagers: boolean;
  };
  fingerprinting: {
    enabled: boolean;
  };
  gpc: {
    enabled: boolean;
  };
  scriptlets: {
    enabled: boolean;
  };
  queryCleaning: {
    enabled: boolean;
  };
  detectionResistance: {
    enabled: boolean;
  };
  referrer: {
    trimCrossSite: boolean;
  };
  updates: {
    channel: UpdateChannel;
    autoCheck: boolean;
  };
  customRules: string;
  siteOverrides: Record<string, SiteOverride>;
  subscriptions: Subscription[];
  autoUpdateFilters: boolean;
}

export interface Stats {
  ads: number;
  trackers: number;
  cookies: number;
  distractions: number;
  youtube: number;
  cosmetic: number;
}

export type StatCounter = keyof Stats;

export interface SubscriptionCacheEntry {
  rules: DnrRule[];
  ruleCount: number;
  unsupportedCount: number;
  truncated: boolean;
  lastUpdated: number;
  fingerprint: string;
}

export interface FilterMeta {
  bundledRulesVersion: string;
  lastUpdate: number | null;
  lastUpdateStatus: 'never' | 'success' | 'error';
  lastUpdateMessage: string;
}

export type RuleCategory = 'ads' | 'trackers' | 'distractions' | 'youtube';

export type DnrResourceType =
  | 'main_frame'
  | 'sub_frame'
  | 'stylesheet'
  | 'script'
  | 'image'
  | 'font'
  | 'object'
  | 'xmlhttprequest'
  | 'ping'
  | 'csp_report'
  | 'media'
  | 'websocket'
  | 'webtransport'
  | 'webbundle'
  | 'other';

export interface DnrHeaderOperation {
  header: string;
  operation: 'append' | 'set' | 'remove';
  value?: string;
}

export interface DnrQueryTransform {
  removeParams?: string[];
  addOrReplaceParams?: Array<{ key: string; value: string; replaceOnly?: boolean }>;
}

export interface DnrUrlTransform {
  scheme?: string;
  host?: string;
  port?: string;
  path?: string;
  query?: string;
  queryTransform?: DnrQueryTransform;
  fragment?: string;
  username?: string;
  password?: string;
}

export interface DnrRedirectAction {
  url?: string;
  extensionPath?: string;
  regexSubstitution?: string;
  transform?: DnrUrlTransform;
}

export interface DnrRuleAction {
  type: 'block' | 'allow' | 'allowAllRequests' | 'upgradeScheme' | 'modifyHeaders' | 'redirect';
  requestHeaders?: DnrHeaderOperation[];
  responseHeaders?: DnrHeaderOperation[];
  redirect?: DnrRedirectAction;
}

export interface DnrRuleCondition {
  urlFilter?: string;
  regexFilter?: string;
  isUrlFilterCaseSensitive?: boolean;
  initiatorDomains?: string[];
  excludedInitiatorDomains?: string[];
  requestDomains?: string[];
  excludedRequestDomains?: string[];
  resourceTypes?: DnrResourceType[];
  excludedResourceTypes?: DnrResourceType[];
  domainType?: 'firstParty' | 'thirdParty';
}

export interface DnrRule {
  id: number;
  priority: number;
  action: DnrRuleAction;
  condition: DnrRuleCondition;
}

export interface FilterEntry {
  domain?: string;
  path?: string;
  urlFilter?: string;
  regexFilter?: string;
  resourceTypes?: DnrResourceType[];
  domainType?: 'firstParty' | 'thirdParty';
}

export interface FilterData {
  ads: FilterEntry[];
  popups: FilterEntry[];
  privacy: FilterEntry[];
  email: FilterEntry[];
  livechat: FilterEntry[];
  consent: FilterEntry[];
  youtube: FilterEntry[];
}

export interface CustomRuleReport {
  supported: number;
  unsupported: number;
  cosmetic: number;
  exceptions: number;
  errors: string[];
  unsupportedLines: string[];
}

export interface CompileResult {
  networkRules: DnrRule[];
  cosmeticHide: CosmeticRule[];
  cosmeticExceptions: CosmeticRule[];
  report: CustomRuleReport;
}

export interface CosmeticRule {
  selector: string;
  domains: string[];
  excludeDomains: string[];
}

export interface SubscriptionUpdateResult {
  id: string;
  name: string;
  ok: boolean;
  ruleCount: number;
  unsupportedCount: number;
  truncated: boolean;
  error?: string;
  lastUpdated?: number;
}

export interface FilterUpdateReport {
  ok: boolean;
  updatedAt: number;
  results: SubscriptionUpdateResult[];
  message: string;
}

export interface Diagnostics {
  version: string;
  chromeVersion: string;
  platform: string;
  enabledRulesets: string[];
  dynamicRuleCount: number;
  dynamicRuleLimit: number;
  customRuleCount: number;
  subscriptionRuleCount: number;
  siteAllowRuleCount: number;
  siteCategoryAllowRuleCount: number;
  lastUpdate: number | null;
  storageBytes: number | null;
  truncated: boolean;
}

export interface SubscriptionStatus {
  ruleCount: number;
  unsupportedCount: number;
  truncated: boolean;
  lastUpdated: number;
}

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
  digest: string | null;
}

export interface ReleaseInfo {
  version: string;
  tag: string;
  name: string;
  url: string;
  notes: string;
  publishedAt: string;
  prerelease: boolean;
  asset: ReleaseAsset | null;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'error'
  | 'rate_limited'
  | 'offline';

export interface UpdateState {
  channel: UpdateChannel;
  status: UpdateStatus;
  currentVersion: string;
  latest: ReleaseInfo | null;
  checkedAt: number | null;
  error: string | null;
  retryAt: number | null;
  dismissedVersion: string | null;
}

export interface PopupState {
  settings: Settings;
  session: Stats;
  total: Stats;
  filterMeta: FilterMeta;
  version: string;
  subscriptionStatus: Record<string, SubscriptionStatus>;
  update: UpdateState;
}

export interface PageContext {
  url: string;
  domain: string | null;
  supported: boolean;
}

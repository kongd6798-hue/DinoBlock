import { normalizeDomain, subscriptionOrigin, validateSubscriptionUrl } from '../core/domain';
import { statsTotal } from '../core/defaults';
import type {
  CookieMode,
  Diagnostics,
  FilterUpdateReport,
  Language,
  PopupState,
  Settings,
  SiteOverride,
  Subscription,
  SubscriptionCategory,
  Theme,
} from '../core/types';
import { FILTER_DATA } from '../filtering/domains';
import { compileCustomRules } from '../filtering/parser';
import { STATIC_RULESET_IDS, enabledStaticRulesets, type StaticRulesetId } from '../filtering/rules';
import { applyI18n, formatDateTime, formatNumber, initI18n, t } from '../ui/i18n';
import { initTheme, setTheme } from '../ui/theme';

interface StateResponse {
  ok: boolean;
  state?: PopupState;
  error?: string;
}

interface DiagnosticsResponse {
  ok: boolean;
  diagnostics?: Diagnostics;
  error?: string;
}

interface FilterUpdateResponse extends StateResponse {
  report?: FilterUpdateReport;
}

const SECTIONS = [
  'general',
  'ads',
  'youtube',
  'cookies',
  'distractions',
  'privacy',
  'filters',
  'statistics',
  'advanced',
  'about',
] as const;
type SectionName = (typeof SECTIONS)[number];

const SITE_FIELDS: Array<{ field: keyof SiteOverride; labelKey: string }> = [
  { field: 'enabled', labelKey: 'adsSiteProtection' },
  { field: 'ads', labelKey: 'adsSiteAds' },
  { field: 'youtube', labelKey: 'adsSiteYoutube' },
  { field: 'cookies', labelKey: 'adsSiteCookies' },
  { field: 'distractions', labelKey: 'adsSiteDistractions' },
  { field: 'privacy', labelKey: 'adsSitePrivacy' },
  { field: 'fingerprinting', labelKey: 'adsSiteFingerprinting' },
  { field: 'scriptlets', labelKey: 'adsSiteScriptlets' },
  { field: 'queryCleaning', labelKey: 'adsSiteQueryCleaning' },
  { field: 'detectionResistance', labelKey: 'adsSiteDetection' },
  { field: 'referrer', labelKey: 'adsSiteReferrer' },
];

let state: PopupState | null = null;
let diagnostics: Diagnostics | null = null;
let customRulesDirty = false;
let toastTimer: number | null = null;
let saveTimer: number | null = null;

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function send<T extends { ok: boolean; error?: string }>(message: unknown): Promise<T> {
  return (await chrome.runtime.sendMessage(message)) as T;
}

function setText(id: string, text: string): void {
  const node = byId<HTMLElement>(id);
  if (node) node.textContent = text;
}

function setValue(id: string, value: string): void {
  const node = byId<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(id);
  if (node) node.value = value;
}

function setChecked(id: string, checked: boolean): void {
  const node = byId<HTMLInputElement>(id);
  if (node) node.checked = checked;
}

function setBadge(id: string, text: string, kind: 'success' | 'danger' | 'warning' | 'info' | 'neutral' = 'neutral'): void {
  const node = byId<HTMLElement>(id);
  if (!node) return;
  node.className = `badge${kind === 'neutral' ? '' : ` badge-${kind}`}`;
  node.textContent = text;
}

function showToast(message: string, kind: 'info' | 'error' = 'info'): void {
  const toast = byId<HTMLElement>('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden', 'error');
  if (kind === 'error') toast.classList.add('error');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.add('hidden'), 5200);
}

function showSaved(): void {
  const status = byId<HTMLElement>('save-status');
  if (!status) return;
  status.textContent = t('optionsSaved');
  status.classList.add('visible');
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => status.classList.remove('visible'), 2200);
}

function showLoadError(message: string): void {
  const banner = byId<HTMLElement>('load-error');
  const text = byId<HTMLElement>('load-error-text');
  if (text) text.textContent = message;
  if (banner) banner.classList.remove('hidden');
}

function clearChildren(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function renderGeneral(): void {
  if (!state) return;
  const s = state.settings;
  setChecked('set-enabled', s.enabled);
  setValue('set-theme', s.theme);
  setValue('set-language', s.language);
  setChecked('set-startup', s.startupEnabled);
  setChecked('set-auto-update', s.autoUpdateFilters);
  setChecked('set-update-auto', s.updates.autoCheck);
  setValue('set-update-channel', s.updates.channel);
  renderUpdateStatus();
}

function updateStatusText(): string {
  if (!state) return '';
  const update = state.update;
  if (update.status === 'checking') return t('updatesStatusChecking');
  if (update.status === 'available') {
    return t('updatesStatusAvailable', [update.latest?.version ?? '', state.version]);
  }
  if (update.status === 'up_to_date') return t('updatesStatusUpToDate', [state.version]);
  if (update.status === 'error') return t('updatesStatusError', [update.error ?? t('unknown')]);
  if (update.status === 'rate_limited') return t('updatesStatusRateLimited');
  if (update.status === 'offline') return t('updatesStatusOffline');
  return t('updatesStatusIdle');
}

function renderUpdateStatus(): void {
  if (!state) return;
  setText('update-check-status', updateStatusText());
  const update = state.update;
  setText(
    'update-check-detail',
    update.checkedAt ? t('updatesLastChecked', [formatDateTime(update.checkedAt)]) : '',
  );
}

function renderCustomReport(): void {
  const reportEl = byId<HTMLElement>('rules-report');
  if (!reportEl || !state) return;
  clearChildren(reportEl);
  const result = compileCustomRules(state.settings.customRules);
  const summary = el(
    'strong',
    undefined,
    t('adsRulesReportSummary', [result.report.supported, result.report.cosmetic, result.report.unsupported]),
  );
  reportEl.appendChild(summary);

  const problems = [...result.report.errors, ...result.report.unsupportedLines.map((line) => `Unsupported: ${line}`)];
  if (problems.length > 0) {
    reportEl.appendChild(el('div', undefined, t('adsRulesUnsupported')));
    const list = el('ul');
    for (const problem of problems.slice(0, 12)) list.appendChild(el('li', undefined, problem));
    reportEl.appendChild(list);
  } else {
    reportEl.appendChild(el('div', 'hint', t('adsRulesValid')));
  }
}

function buildSiteItem(domain: string, override: SiteOverride): HTMLElement {
  const item = el('div', 'site-item');
  item.dataset.domain = domain;

  const head = el('div', 'site-item-head');
  head.appendChild(el('span', 'site-domain-name', domain));
  const remove = el('button', 'btn btn-sm btn-danger', t('remove'));
  remove.type = 'button';
  remove.addEventListener('click', () => void removeSite(domain));
  head.appendChild(remove);
  item.appendChild(head);

  const options = el('div', 'site-options');
  for (const { field, labelKey } of SITE_FIELDS) {
    const label = el('label', 'site-option');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = override[field] !== false;
    input.dataset.field = field;
    input.dataset.domain = domain;
    input.addEventListener('change', () => {
      void updateSiteField(domain, field, input.checked);
    });
    label.appendChild(input);
    label.appendChild(document.createTextNode(t(labelKey)));
    options.appendChild(label);
  }
  item.appendChild(options);
  return item;
}

function renderSites(): void {
  const list = byId<HTMLElement>('site-list');
  if (!list || !state) return;
  clearChildren(list);
  const entries = Object.entries(state.settings.siteOverrides).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    list.appendChild(el('div', 'empty-state', t('adsNoSites')));
    return;
  }
  for (const [domain, override] of entries) list.appendChild(buildSiteItem(domain, override));
}

function renderAds(): void {
  if (!state) return;
  const s = state.settings;
  setChecked('set-ads-enabled', s.ads.enabled);
  setChecked('set-ads-display', s.ads.categories.display);
  setChecked('set-ads-popups', s.ads.categories.popups);
  setChecked('set-ads-sponsored', s.ads.categories.sponsored);
  setChecked('set-scriptlets-enabled', s.scriptlets.enabled);
  const textarea = byId<HTMLTextAreaElement>('custom-rules');
  if (textarea && !customRulesDirty) textarea.value = s.customRules;
  renderCustomReport();
  renderSites();
}

function renderYoutube(): void {
  if (!state) return;
  const s = state.settings;
  setChecked('set-youtube-enabled', s.youtube.enabled);
  setChecked('set-youtube-block', s.youtube.blockAdRequests);
  setChecked('set-youtube-hide', s.youtube.hideAdSlots);
  setChecked('set-youtube-skip', s.youtube.autoSkip);

  setBadge('yt-status-enabled', s.youtube.enabled ? t('enabled') : t('disabled'), s.youtube.enabled ? 'success' : 'danger');
  const rulesetActive = Boolean(diagnostics?.enabledRulesets.includes('youtube'));
  setBadge(
    'yt-status-rules',
    rulesetActive ? t('filtersRulesetActive') : t('filtersRulesetInactive'),
    rulesetActive ? 'success' : 'neutral',
  );
  setText('yt-status-stats', formatNumber(state.session.youtube));
}

function renderCookies(): void {
  if (!state) return;
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="cookie-mode"]')) {
    radio.checked = radio.value === state.settings.cookies.mode;
  }
  setText('cookie-session-count', formatNumber(state.session.cookies));
}

function renderDistractions(): void {
  if (!state) return;
  const d = state.settings.distractions;
  setChecked('set-dist-enabled', d.enabled);
  setChecked('set-dist-newsletter', d.newsletter);
  setChecked('set-dist-popups', d.popups);
  setChecked('set-dist-social', d.social);
  setChecked('set-dist-promos', d.promos);
  setChecked('set-dist-notifications', d.notifications);
}

function renderPrivacy(): void {
  if (!state) return;
  setChecked('set-privacy-enabled', state.settings.privacy.enabled);
  setChecked('set-fingerprinting-enabled', state.settings.fingerprinting.enabled);
  setChecked('set-privacy-email', state.settings.privacy.emailTracking);
  setChecked('set-privacy-livechat', state.settings.privacy.liveChat);
  setChecked('set-privacy-consent', state.settings.privacy.consentManagers);
  setChecked('set-query-cleaning', state.settings.queryCleaning.enabled);
  setChecked('set-gpc-enabled', state.settings.gpc.enabled);
  setChecked('set-detection-enabled', state.settings.detectionResistance.enabled);
  setChecked('set-referrer-trim', state.settings.referrer.trimCrossSite);
}

function rulesetLabel(id: StaticRulesetId): string {
  if (id === 'ads') return t('filtersRulesetAds');
  if (id === 'popups') return t('filtersRulesetPopups');
  if (id === 'privacy') return t('filtersRulesetPrivacy');
  if (id === 'email') return t('filtersRulesetEmail');
  if (id === 'livechat') return t('filtersRulesetLivechat');
  if (id === 'consent') return t('filtersRulesetConsent');
  return t('filtersRulesetYoutube');
}

function renderFilters(): void {
  const bundled = byId<HTMLElement>('bundled-list');
  if (bundled && state) {
    clearChildren(bundled);
    const active = enabledStaticRulesets(state.settings);
    for (const id of STATIC_RULESET_IDS) {
      const isActive = active.includes(id);
      const row = el('div', 'list-row');
      const main = el('div', 'list-row-main');
      const title = el('div', 'list-row-title');
      title.appendChild(el('span', undefined, rulesetLabel(id)));
      title.appendChild(el('span', `badge${isActive ? ' badge-success' : ''}`, isActive ? t('filtersRulesetActive') : t('filtersRulesetInactive')));
      main.appendChild(title);
      main.appendChild(el('div', 'list-row-sub', t('filtersRulesetRules', [FILTER_DATA[id].length])));
      row.appendChild(main);
      bundled.appendChild(row);
    }
  }

  if (state) {
    const meta = state.filterMeta;
    setText('filters-last-update', meta.lastUpdate ? formatDateTime(meta.lastUpdate) : t('filtersLastUpdateNever'));
    setText('filters-status', meta.lastUpdateMessage || '');
  }

  if (diagnostics) {
    setText('filters-validation', diagnostics.truncated ? t('filtersValidationTruncated') : t('filtersValidationOk'));
    setText('filters-dynamic-count', t('filtersDynamicCount', [diagnostics.dynamicRuleCount, diagnostics.dynamicRuleLimit]));
  } else {
    setText('filters-validation', '—');
    setText('filters-dynamic-count', '');
  }

  const subscriptionsEl = byId<HTMLElement>('subscriptions-list');
  if (!subscriptionsEl || !state) return;
  clearChildren(subscriptionsEl);
  for (const sub of state.settings.subscriptions) {
    subscriptionsEl.appendChild(buildSubscriptionRow(sub));
  }
}

function categoryLabel(category: SubscriptionCategory): string {
  if (category === 'privacy') return t('filtersCategoryPrivacy');
  if (category === 'distractions') return t('filtersCategoryDistractions');
  return t('filtersCategoryAds');
}

function buildSubscriptionRow(sub: Subscription): HTMLElement {
  const status = state?.subscriptionStatus[sub.id];
  const row = el('div', 'list-row');
  row.dataset.subscriptionId = sub.id;

  const main = el('div', 'list-row-main');
  const title = el('div', 'list-row-title');
  title.appendChild(el('span', undefined, sub.name));
  title.appendChild(el('span', 'badge', categoryLabel(sub.category)));
  title.appendChild(el('span', `badge${sub.enabled ? ' badge-success' : ''}`, sub.enabled ? t('enabled') : t('disabled')));
  if (sub.builtin) title.appendChild(el('span', 'badge badge-info', 'EasyList'));
  main.appendChild(title);
  main.appendChild(el('div', 'list-row-url', sub.url));

  const parts: string[] = [];
  if (status && status.lastUpdated > 0) {
    parts.push(t('filtersSubscriptionUpdated', [formatDateTime(status.lastUpdated)]));
    parts.push(t('filtersSubscriptionRules', [formatNumber(status.ruleCount)]));
    parts.push(t('filtersSubscriptionUnsupported', [formatNumber(status.unsupportedCount)]));
  } else {
    parts.push(t('filtersSubscriptionNever'));
  }
  if (status?.truncated) parts.push(t('filtersSubscriptionTruncated'));
  main.appendChild(el('div', 'list-row-sub', parts.join(' · ')));
  row.appendChild(main);

  const side = el('div', 'list-row-side');
  const switchLabel = el('label', 'switch');
  switchLabel.title = t('filtersSubscriptionEnable', [sub.name]);
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = sub.enabled;
  checkbox.setAttribute('aria-label', t('filtersSubscriptionEnable', [sub.name]));
  checkbox.addEventListener('change', () => {
    void toggleSubscription(sub, checkbox.checked);
  });
  switchLabel.appendChild(checkbox);
  const track = el('span', 'switch-track');
  track.appendChild(el('span', 'switch-thumb'));
  switchLabel.appendChild(track);
  side.appendChild(switchLabel);

  if (!sub.builtin) {
    const remove = el('button', 'btn btn-sm btn-danger', t('remove'));
    remove.type = 'button';
    remove.setAttribute('aria-label', t('filtersSubscriptionRemove', [sub.name]));
    remove.addEventListener('click', () => void removeSubscription(sub));
    side.appendChild(remove);
  }
  row.appendChild(side);
  return row;
}

function renderStatistics(): void {
  if (!state) return;
  const { session, total } = state;
  const s = (id: string, value: number) => setText(id, formatNumber(value));
  s('stat-session-ads', session.ads);
  s('stat-session-trackers', session.trackers);
  s('stat-session-cookies', session.cookies);
  s('stat-session-distractions', session.distractions);
  s('stat-session-youtube', session.youtube);
  s('stat-session-cosmetic', session.cosmetic);
  s('stat-session-total', statsTotal(session));
  s('stat-total-ads', total.ads);
  s('stat-total-trackers', total.trackers);
  s('stat-total-cookies', total.cookies);
  s('stat-total-distractions', total.distractions);
  s('stat-total-youtube', total.youtube);
  s('stat-total-cosmetic', total.cosmetic);
  s('stat-total-total', statsTotal(total));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderDiagnostics(): void {
  const list = byId<HTMLElement>('diagnostics-list');
  if (!list) return;
  clearChildren(list);
  if (!diagnostics) {
    list.appendChild(el('div', 'empty-state', t('loading')));
    return;
  }
  const d = diagnostics;
  const rows: Array<[string, string]> = [
    [t('diagVersion'), d.version],
    [t('diagChrome'), d.chromeVersion],
    [t('diagPlatform'), d.platform],
    [t('diagEnabledRulesets'), d.enabledRulesets.length ? d.enabledRulesets.join(', ') : t('diagNone')],
    [t('diagDynamicRules'), `${formatNumber(d.dynamicRuleCount)} / ${formatNumber(d.dynamicRuleLimit)}`],
    [t('diagCustomRules'), formatNumber(d.customRuleCount)],
    [t('diagSubscriptionRules'), formatNumber(d.subscriptionRuleCount)],
    [t('diagSiteAllowRules'), formatNumber(d.siteAllowRuleCount)],
    [t('diagSiteCategoryRules'), formatNumber(d.siteCategoryAllowRuleCount)],
    [t('diagLastUpdate'), d.lastUpdate ? formatDateTime(d.lastUpdate) : t('never')],
    [t('diagStorage'), d.storageBytes !== null ? t('diagBytes', [formatBytes(d.storageBytes)]) : '—'],
  ];
  for (const [label, value] of rows) {
    const row = el('div', 'kv');
    row.appendChild(el('span', undefined, label));
    row.appendChild(el('strong', undefined, value));
    list.appendChild(row);
  }
}

function renderAbout(): void {
  if (!state) return;
  setText('sidebar-version', state.version);
  setText('about-version', state.version);
}

async function handleGpcToggle(checked: boolean): Promise<void> {
  let granted = true;
  if (checked) {
    try {
      granted = await chrome.permissions.request({ origins: ['https://*/*'] });
    } catch {
      granted = false;
    }
  }
  const ok = await savePatch({ gpc: { enabled: checked } });
  if (checked && ok && !granted) showToast(t('privacyGpcPermission'), 'error');
}

async function handleQueryCleaningToggle(checked: boolean): Promise<void> {
  if (checked) {
    let granted = false;
    try {
      granted = await chrome.permissions.request({ origins: ['http://*/*', 'https://*/*'] });
    } catch {
      granted = false;
    }
    if (!granted) {
      showToast(t('privacyQueryCleaningPermission'), 'error');
      renderPrivacy();
      return;
    }
  }
  await savePatch({ queryCleaning: { enabled: checked } });
}

async function handleReferrerTrimToggle(checked: boolean): Promise<void> {
  if (checked) {
    let granted = false;
    try {
      granted = await chrome.permissions.request({ origins: ['http://*/*', 'https://*/*'] });
    } catch {
      granted = false;
    }
    if (!granted) {
      showToast(t('privacyReferrerTrimPermission'), 'error');
      renderPrivacy();
      return;
    }
  }
  await savePatch({ referrer: { trimCrossSite: checked } });
}

async function checkUpdatesNow(): Promise<void> {
  const button = byId<HTMLButtonElement>('check-updates');
  if (button) {
    button.disabled = true;
    button.textContent = t('updatesChecking');
  }
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:checkUpdates', force: true });
    if (response.ok && response.state) state = response.state;
    renderGeneral();
    const update = state?.update;
    if (update?.status === 'available' && update.latest) {
      showToast(t('updatesFound', [update.latest.version]));
    } else if (update?.status === 'up_to_date') {
      showToast(t('updatesNotFound'));
    } else if (update) {
      showToast(t('updatesCheckFailed', [update.error ?? update.status]), 'error');
    }
  } catch (error) {
    showToast(t('updatesCheckFailed', [error instanceof Error ? error.message : String(error)]), 'error');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = t('updatesCheckButton');
    }
  }
}

function renderAll(): void {
  if (!state) return;
  renderGeneral();
  renderAds();
  renderYoutube();
  renderCookies();
  renderDistractions();
  renderPrivacy();
  renderFilters();
  renderStatistics();
  renderDiagnostics();
  renderAbout();
}

async function loadDiagnostics(): Promise<void> {
  try {
    const response = await send<DiagnosticsResponse>({ type: 'dinoblock:getDiagnostics' });
    if (response.ok && response.diagnostics) diagnostics = response.diagnostics;
  } catch {
    // Diagnostics are optional; keep the previous values.
  }
  renderDiagnostics();
  renderYoutube();
  renderFilters();
}

async function savePatch(patch: Record<string, unknown>, silent = false): Promise<boolean> {
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:updateSettings', patch });
    if (!response.ok || !response.state) {
      showToast(t('optionsSaveError', [response.error ?? t('errorGeneric')]), 'error');
      renderAll();
      return false;
    }
    state = response.state;
    renderAll();
    if (!silent) showSaved();
    void loadDiagnostics();
    return true;
  } catch (error) {
    showToast(t('optionsSaveError', [error instanceof Error ? error.message : String(error)]), 'error');
    renderAll();
    return false;
  }
}

async function updateSiteField(domain: string, field: keyof SiteOverride, checked: boolean): Promise<void> {
  if (!state) return;
  const current = state.settings.siteOverrides[domain] ?? {};
  const next: SiteOverride = { ...current, [field]: checked };
  const response = await send<StateResponse>({ type: 'dinoblock:setSiteOverride', domain, override: next });
  if (!response.ok || !response.state) {
    showToast(response.error ?? t('errorGeneric'), 'error');
    renderSites();
    return;
  }
  state = response.state;
  renderSites();
  renderAds();
  showSaved();
  void loadDiagnostics();
}

async function removeSite(domain: string): Promise<void> {
  if (!state) return;
  const response = await send<StateResponse>({ type: 'dinoblock:setSiteOverride', domain, override: null });
  if (!response.ok || !response.state) {
    showToast(response.error ?? t('errorGeneric'), 'error');
    return;
  }
  state = response.state;
  renderAll();
  showToast(t('adsSiteRemoved'));
  void loadDiagnostics();
}

async function addSite(): Promise<void> {
  if (!state) return;
  const input = byId<HTMLInputElement>('add-site-input');
  if (!input) return;
  const domain = normalizeDomain(input.value);
  if (!domain) {
    showToast(t('adsSiteInvalid'), 'error');
    return;
  }
  const existing = state.settings.siteOverrides[domain];
  if (!existing && Object.keys(state.settings.siteOverrides).length >= 100) {
    showToast(t('adsSiteLimit'), 'error');
    return;
  }
  const next: SiteOverride = { ...(existing ?? {}), enabled: false };
  const response = await send<StateResponse>({ type: 'dinoblock:setSiteOverride', domain, override: next });
  if (!response.ok || !response.state) {
    showToast(response.error ?? t('errorGeneric'), 'error');
    return;
  }
  state = response.state;
  input.value = '';
  renderAds();
  showSaved();
  showToast(t('adsSiteAdded'));
  void loadDiagnostics();
}

async function runUpdateFilters(): Promise<void> {
  const button = byId<HTMLButtonElement>('update-filters');
  if (button) {
    button.disabled = true;
    button.textContent = t('filtersUpdating');
  }
  try {
    const response = await send<FilterUpdateResponse>({ type: 'dinoblock:updateFilters' });
    if (response.state) state = response.state;
    renderAll();
    if (response.ok) showToast(t('filtersUpdateSuccess'));
    else showToast(t('filtersUpdateFailed', [response.error ?? response.report?.message ?? t('errorGeneric')]), 'error');
    await loadDiagnostics();
  } catch (error) {
    showToast(t('filtersUpdateFailed', [error instanceof Error ? error.message : String(error)]), 'error');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = t('filtersUpdateButton');
    }
  }
}

async function toggleSubscription(sub: Subscription, enabled: boolean): Promise<void> {
  if (!state) return;
  if (enabled) {
    const origin = subscriptionOrigin(sub.url);
    if (!origin) {
      showToast(t('filtersAddInvalid'), 'error');
      renderFilters();
      return;
    }
    let granted = false;
    try {
      granted = await chrome.permissions.request({ origins: [origin] });
    } catch {
      granted = false;
    }
    if (!granted) {
      showToast(t('filtersSubscriptionPermission'), 'error');
      renderFilters();
      return;
    }
  }
  const subscriptions = state.settings.subscriptions.map((item) =>
    item.id === sub.id ? { ...item, enabled } : item,
  );
  const ok = await savePatch({ subscriptions }, true);
  if (!ok) {
    renderFilters();
    return;
  }
  renderFilters();
  if (enabled) await runUpdateFilters();
  else await loadDiagnostics();
}

async function removeSubscription(sub: Subscription): Promise<void> {
  if (!window.confirm(t('filtersSubscriptionRemoveConfirm', [sub.name]))) return;
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:removeSubscription', id: sub.id });
    if (!response.ok || !response.state) {
      showToast(response.error ?? t('errorGeneric'), 'error');
      return;
    }
    state = response.state;
    renderAll();
    showSaved();
    await loadDiagnostics();
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), 'error');
  }
}

async function addSubscription(): Promise<void> {
  if (!state) return;
  const nameInput = byId<HTMLInputElement>('sub-name');
  const urlInput = byId<HTMLInputElement>('sub-url');
  const categorySelect = byId<HTMLSelectElement>('sub-category');
  if (!nameInput || !urlInput || !categorySelect) return;
  const name = nameInput.value.trim();
  const url = urlInput.value.trim();
  if (!name || validateSubscriptionUrl(url) !== null) {
    showToast(t('filtersAddInvalid'), 'error');
    return;
  }
  const origin = subscriptionOrigin(url);
  if (!origin) {
    showToast(t('filtersAddInvalid'), 'error');
    return;
  }
  let granted = false;
  try {
    granted = await chrome.permissions.request({ origins: [origin] });
  } catch {
    granted = false;
  }
  if (!granted) {
    showToast(t('filtersAddPermission'), 'error');
    return;
  }
  try {
    const response = await send<StateResponse>({
      type: 'dinoblock:addSubscription',
      subscription: {
        name,
        url,
        category: categorySelect.value as SubscriptionCategory,
        enabled: true,
        license: 'User subscription',
      },
    });
    if (!response.ok || !response.state) {
      showToast(response.error ?? t('filtersAddInvalid'), 'error');
      return;
    }
    state = response.state;
    nameInput.value = '';
    urlInput.value = '';
    renderAll();
    showToast(t('filtersAddSuccess'));
    await runUpdateFilters();
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), 'error');
  }
}

async function resetStatistics(scope: 'session' | 'total' | 'all'): Promise<void> {
  if (!window.confirm(t('statsResetConfirm'))) return;
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:resetStats', scope });
    if (!response.ok || !response.state) {
      showToast(response.error ?? t('errorGeneric'), 'error');
      return;
    }
    state = response.state;
    renderAll();
    showToast(t('statsResetDone'));
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), 'error');
  }
}

function exportConfiguration(): void {
  if (!state) return;
  const blob = new Blob([JSON.stringify(state.settings, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `dinoblock-config-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importConfiguration(file: File): Promise<void> {
  try {
    const text = await file.text();
    const previousLanguage = state?.settings.language;
    const response = await send<StateResponse>({ type: 'dinoblock:importConfig', json: text });
    if (!response.ok || !response.state) {
      showToast(t('advancedImportError', [response.error ?? t('errorGeneric')]), 'error');
      return;
    }
    state = response.state;
    diagnostics = null;
    showToast(t('advancedImportSuccess'));
    if (state.settings.language !== previousLanguage) {
      window.setTimeout(() => window.location.reload(), 500);
      return;
    }
    applyI18n();
    initTheme(state.settings.theme);
    customRulesDirty = false;
    renderAll();
    await loadDiagnostics();
  } catch (error) {
    showToast(t('advancedImportError', [error instanceof Error ? error.message : String(error)]), 'error');
  }
}

async function resetSettings(): Promise<void> {
  if (!window.confirm(t('advancedResetConfirm'))) return;
  try {
    const previousLanguage = state?.settings.language;
    const response = await send<StateResponse>({ type: 'dinoblock:resetSettings' });
    if (!response.ok || !response.state) {
      showToast(response.error ?? t('errorGeneric'), 'error');
      return;
    }
    state = response.state;
    diagnostics = null;
    customRulesDirty = false;
    showToast(t('advancedResetDone'));
    if (state.settings.language !== previousLanguage) {
      window.setTimeout(() => window.location.reload(), 500);
      return;
    }
    applyI18n();
    initTheme(state.settings.theme);
    renderAll();
    await loadDiagnostics();
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), 'error');
  }
}

function showSection(name: string): void {
  const section = (SECTIONS as readonly string[]).includes(name) ? (name as SectionName) : 'general';
  for (const node of document.querySelectorAll<HTMLElement>('.settings-section')) {
    node.classList.toggle('active', node.dataset.section === section);
  }
  for (const node of document.querySelectorAll<HTMLElement>('.nav-item')) {
    node.classList.toggle('active', node.dataset.section === section);
  }
  if (location.hash.slice(1) !== section) history.replaceState(null, '', `#${section}`);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function bindCheckbox(id: string, handler: (checked: boolean) => void): void {
  const input = byId<HTMLInputElement>(id);
  if (!input) return;
  input.addEventListener('change', () => handler(input.checked));
}

function bindStaticEvents(): void {
  for (const nav of document.querySelectorAll<HTMLButtonElement>('.nav-item')) {
    nav.addEventListener('click', () => showSection(nav.dataset.section ?? 'general'));
  }
  window.addEventListener('hashchange', () => showSection(location.hash.slice(1)));

  bindCheckbox('set-enabled', (checked) => void savePatch({ enabled: checked }));
  bindCheckbox('set-startup', (checked) => void savePatch({ startupEnabled: checked }));
  bindCheckbox('set-auto-update', (checked) => void savePatch({ autoUpdateFilters: checked }));
  bindCheckbox('set-update-auto', (checked) => void savePatch({ updates: { autoCheck: checked } }));
  byId<HTMLButtonElement>('check-updates')?.addEventListener('click', () => void checkUpdatesNow());
  byId<HTMLSelectElement>('set-update-channel')?.addEventListener('change', (event) => {
    const channel = (event.target as HTMLSelectElement).value === 'development' ? 'development' : 'stable';
    void savePatch({ updates: { channel } }).then(async (ok) => {
      if (!ok) {
        renderGeneral();
        return;
      }
      try {
        const response = await send<StateResponse>({ type: 'dinoblock:checkUpdates', force: true });
        if (response.ok && response.state) state = response.state;
        renderGeneral();
      } catch {
        // Keep the previous status when a check cannot run.
      }
    });
  });
  byId<HTMLSelectElement>('set-theme')?.addEventListener('change', (event) => {
    const value = (event.target as HTMLSelectElement).value as Theme;
    void savePatch({ theme: value }).then((ok) => {
      if (ok) {
        setTheme(value);
        showSaved();
      } else {
        renderGeneral();
      }
    });
  });
  byId<HTMLSelectElement>('set-language')?.addEventListener('change', (event) => {
    const value = (event.target as HTMLSelectElement).value as Language;
    void savePatch({ language: value }).then((ok) => {
      if (ok) window.location.reload();
      else renderGeneral();
    });
  });

  bindCheckbox('set-ads-enabled', (checked) => void savePatch({ ads: { enabled: checked } }));
  bindCheckbox('set-ads-display', (checked) => void savePatch({ ads: { categories: { display: checked } } }));
  bindCheckbox('set-ads-popups', (checked) => void savePatch({ ads: { categories: { popups: checked } } }));
  bindCheckbox('set-ads-sponsored', (checked) => void savePatch({ ads: { categories: { sponsored: checked } } }));
  bindCheckbox('set-scriptlets-enabled', (checked) =>
    void savePatch({ scriptlets: { enabled: checked } }),
  );
  byId<HTMLTextAreaElement>('custom-rules')?.addEventListener('input', () => {
    customRulesDirty = true;
  });
  byId<HTMLButtonElement>('save-custom-rules')?.addEventListener('click', () => {
    const textarea = byId<HTMLTextAreaElement>('custom-rules');
    if (!textarea) return;
    void savePatch({ customRules: textarea.value }).then((ok) => {
      if (ok) {
        customRulesDirty = false;
        renderAds();
        showSaved();
      }
    });
  });
  byId<HTMLButtonElement>('add-site-button')?.addEventListener('click', () => void addSite());
  byId<HTMLInputElement>('add-site-input')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void addSite();
    }
  });

  bindCheckbox('set-youtube-enabled', (checked) => void savePatch({ youtube: { enabled: checked } }));
  bindCheckbox('set-youtube-block', (checked) => void savePatch({ youtube: { blockAdRequests: checked } }));
  bindCheckbox('set-youtube-hide', (checked) => void savePatch({ youtube: { hideAdSlots: checked } }));
  bindCheckbox('set-youtube-skip', (checked) => void savePatch({ youtube: { autoSkip: checked } }));

  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="cookie-mode"]')) {
    radio.addEventListener('change', () => {
      if (radio.checked) void savePatch({ cookies: { mode: radio.value as CookieMode } });
    });
  }

  bindCheckbox('set-dist-enabled', (checked) => void savePatch({ distractions: { enabled: checked } }));
  bindCheckbox('set-dist-newsletter', (checked) => void savePatch({ distractions: { newsletter: checked } }));
  bindCheckbox('set-dist-popups', (checked) => void savePatch({ distractions: { popups: checked } }));
  bindCheckbox('set-dist-social', (checked) => void savePatch({ distractions: { social: checked } }));
  bindCheckbox('set-dist-promos', (checked) => void savePatch({ distractions: { promos: checked } }));
  bindCheckbox('set-dist-notifications', (checked) =>
    void savePatch({ distractions: { notifications: checked } }),
  );

  bindCheckbox('set-privacy-enabled', (checked) => void savePatch({ privacy: { enabled: checked } }));
  bindCheckbox('set-fingerprinting-enabled', (checked) =>
    void savePatch({ fingerprinting: { enabled: checked } }),
  );
  bindCheckbox('set-privacy-email', (checked) =>
    void savePatch({ privacy: { emailTracking: checked } }),
  );
  bindCheckbox('set-privacy-livechat', (checked) =>
    void savePatch({ privacy: { liveChat: checked } }),
  );
  bindCheckbox('set-privacy-consent', (checked) =>
    void savePatch({ privacy: { consentManagers: checked } }),
  );
  bindCheckbox('set-query-cleaning', (checked) => void handleQueryCleaningToggle(checked));
  bindCheckbox('set-gpc-enabled', (checked) => void handleGpcToggle(checked));
  bindCheckbox('set-detection-enabled', (checked) =>
    void savePatch({ detectionResistance: { enabled: checked } }),
  );
  bindCheckbox('set-referrer-trim', (checked) => void handleReferrerTrimToggle(checked));
  byId<HTMLButtonElement>('open-privacy-policy')?.addEventListener('click', () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('privacy.html') });
  });

  byId<HTMLButtonElement>('update-filters')?.addEventListener('click', () => void runUpdateFilters());
  byId<HTMLButtonElement>('add-subscription')?.addEventListener('click', () => void addSubscription());

  byId<HTMLButtonElement>('reset-session')?.addEventListener('click', () => void resetStatistics('session'));
  byId<HTMLButtonElement>('reset-total')?.addEventListener('click', () => void resetStatistics('total'));
  byId<HTMLButtonElement>('reset-all')?.addEventListener('click', () => void resetStatistics('all'));

  byId<HTMLButtonElement>('export-config')?.addEventListener('click', exportConfiguration);
  const importButton = byId<HTMLButtonElement>('import-config');
  const importFile = byId<HTMLInputElement>('import-file');
  importButton?.addEventListener('click', () => importFile?.click());
  importFile?.addEventListener('change', () => {
    const file = importFile.files?.[0];
    importFile.value = '';
    if (file) void importConfiguration(file);
  });
  byId<HTMLButtonElement>('reset-settings')?.addEventListener('click', () => void resetSettings());
  byId<HTMLButtonElement>('refresh-diagnostics')?.addEventListener('click', () => {
    void loadDiagnostics().then(() => showSaved());
  });
  byId<HTMLButtonElement>('go-custom-rules')?.addEventListener('click', () => {
    showSection('ads');
    window.setTimeout(() => byId<HTMLTextAreaElement>('custom-rules')?.focus(), 100);
  });

  byId<HTMLButtonElement>('about-privacy')?.addEventListener('click', () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('privacy.html') });
  });
  byId<HTMLButtonElement>('about-docs')?.addEventListener('click', () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('documentation.html') });
  });

  byId<HTMLButtonElement>('retry-load')?.addEventListener('click', () => void load());
}

async function load(): Promise<void> {
  byId<HTMLElement>('load-error')?.classList.add('hidden');
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:getState' });
    if (!response.ok || !response.state) throw new Error(response.error ?? t('errorGeneric'));
    state = response.state;
    await initI18n(state.settings.language);
    applyI18n();
    initTheme(state.settings.theme);
    renderAll();
    await loadDiagnostics();
  } catch (error) {
    showLoadError(`${t('popupError')} ${error instanceof Error ? error.message : ''}`.trim());
  }
}

async function init(): Promise<void> {
  await initI18n('auto');
  applyI18n();
  initTheme('system');
  bindStaticEvents();
  showSection(location.hash.slice(1) || 'general');
  await load();
}

void init();

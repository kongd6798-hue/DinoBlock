import { statsTotal } from '../core/defaults';
import { findSiteOverrideKey, hostnameFromUrl, isSupportedPageUrl } from '../core/domain';
import { isUpdateAvailable } from '../core/update';
import type { PageContext, PopupState, Settings, SiteOverride } from '../core/types';
import { applyI18n, formatNumber, initI18n, t } from '../ui/i18n';
import { initTheme } from '../ui/theme';

interface StateResponse {
  ok: boolean;
  state?: PopupState;
  error?: string;
}

interface UpdateActionResponse extends StateResponse {
  messageKey?: string;
}

let state: PopupState | null = null;
let page: PageContext = { url: '', domain: null, supported: false };
let messageTimer: number | null = null;
let notesOpen = false;
let renderedUpdateVersion: string | null = null;

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

async function send<T extends { ok: boolean; error?: string }>(message: unknown): Promise<T> {
  return (await chrome.runtime.sendMessage(message)) as T;
}

function showMessage(text: string, kind: 'info' | 'error' = 'info'): void {
  const el = byId<HTMLParagraphElement>('popup-message');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('hidden', 'error');
  if (kind === 'error') el.classList.add('error');
  if (messageTimer !== null) window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => el.classList.add('hidden'), 4500);
}

function currentOverride(): SiteOverride | undefined {
  if (!state || !page.domain) return undefined;
  const key = findSiteOverrideKey(page.domain, state.settings.siteOverrides);
  return key ? state.settings.siteOverrides[key] : undefined;
}

function siteEnabled(): boolean {
  return currentOverride()?.enabled !== false;
}

function setText(id: string, text: string): void {
  const el = byId<HTMLElement>(id);
  if (el) el.textContent = text;
}

function setChecked(id: string, checked: boolean): void {
  const el = byId<HTMLInputElement>(id);
  if (el) el.checked = checked;
}

function statusFor(): { title: string; sub: string; className: string } {
  if (!state) {
    return { title: t('popupError'), sub: '', className: 'status-neutral' };
  }
  if (!page.supported) {
    return { title: t('popupStatusUnsupported'), sub: t('popupStatusUnsupportedSub'), className: 'status-neutral' };
  }
  if (!state.settings.enabled) {
    return { title: t('popupStatusDisabled'), sub: t('popupStatusDisabledSub'), className: 'status-disabled' };
  }
  if (!siteEnabled()) {
    return {
      title: t('popupStatusPausedSite'),
      sub: t('popupStatusPausedSub', [page.domain ?? '']),
      className: 'status-paused',
    };
  }
  return { title: t('popupStatusActive'), sub: t('popupStatusActiveSub'), className: 'status-active' };
}

function render(): void {
  if (!state) return;
  const { settings, session, total } = state;
  const status = statusFor();
  const card = byId<HTMLElement>('status-card');
  if (card) {
    card.classList.remove('status-active', 'status-disabled', 'status-paused', 'status-neutral');
    card.classList.add(status.className);
  }
  setText('status-title', status.title);
  setText('status-sub', status.sub);

  const siteRow = byId<HTMLElement>('site-row');
  const siteToggle = byId<HTMLInputElement>('site-toggle');
  if (siteRow && siteToggle) {
    const domainEl = byId<HTMLElement>('site-domain');
    if (page.supported && page.domain) {
      if (domainEl) domainEl.textContent = page.domain;
      siteToggle.disabled = false;
      siteToggle.checked = siteEnabled();
      siteRow.classList.remove('site-row-disabled');
      siteToggle.title = siteEnabled() ? t('popupDisableSite') : t('popupEnableSite');
      siteToggle.setAttribute('aria-label', siteEnabled() ? t('popupDisableSite') : t('popupEnableSite'));
    } else {
      if (domainEl) domainEl.textContent = t('popupSiteUnsupported');
      siteToggle.checked = false;
      siteToggle.disabled = true;
      siteRow.classList.add('site-row-disabled');
    }
  }

  setText('stat-ads', formatNumber(session.ads));
  setText('stat-trackers', formatNumber(session.trackers));
  setText('stat-session', formatNumber(statsTotal(session)));
  setText('stat-total', formatNumber(statsTotal(total)));
  setText('all-time-breakdown', t('popupAllTimeBreakdown', [formatNumber(total.ads), formatNumber(total.trackers)]));

  setChecked('toggle-ads', settings.ads.enabled);
  setChecked('toggle-youtube', settings.youtube.enabled);
  setChecked('toggle-cookies', settings.cookies.mode !== 'disabled');
  setChecked('toggle-distractions', settings.distractions.enabled);
  setChecked('toggle-privacy', settings.privacy.enabled);

  const cookieSub = byId<HTMLElement>('cookie-sub');
  if (cookieSub) {
    const key =
      settings.cookies.mode === 'manual'
        ? 'popupCookiesSubManual'
        : settings.cookies.mode === 'disabled'
          ? 'popupCookiesSubDisabled'
          : 'popupCookiesSubAuto';
    cookieSub.textContent = t(key);
  }
  renderUpdate();
}

function setUpdateMessage(text: string | null, error = false): void {
  const node = byId<HTMLElement>('update-action-message');
  if (!node) return;
  if (!text) {
    node.classList.add('hidden');
    node.textContent = '';
    return;
  }
  node.textContent = text;
  node.classList.remove('hidden');
  node.classList.toggle('error', error);
}

function renderUpdate(): void {
  if (!state) return;
  const notice = byId<HTMLElement>('update-notice');
  if (!notice) return;
  const update = state.update;
  const latest = update.latest;
  const visible = Boolean(latest && isUpdateAvailable(update) && update.dismissedVersion !== latest.version);
  notice.classList.toggle('hidden', !visible);
  if (!visible || !latest) return;

  if (renderedUpdateVersion !== latest.version) {
    renderedUpdateVersion = latest.version;
    notesOpen = false;
    setUpdateMessage(null);
  }
  setText('update-version-line', t('popupUpdateVersionLine', [latest.version, state.version]));
  setText('update-release-name', latest.name);
  setText('update-notes-text', latest.notes.trim() || t('popupUpdateNoNotes'));
  const notes = byId<HTMLElement>('update-notes');
  const whatsNew = byId<HTMLButtonElement>('update-whats-new');
  notes?.classList.toggle('hidden', !notesOpen);
  whatsNew?.setAttribute('aria-expanded', notesOpen ? 'true' : 'false');
}

async function refreshUpdateInBackground(): Promise<void> {
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:checkUpdates', force: false });
    if (response.ok && response.state) {
      state = response.state;
      render();
    }
  } catch {
    // An update check must never block the popup or normal protection.
  }
}

async function performUpdate(): Promise<void> {
  if (!state?.update.latest) return;
  const button = byId<HTMLButtonElement>('update-download');
  if (button) button.disabled = true;
  setUpdateMessage(null);
  try {
    const response = await send<UpdateActionResponse>({ type: 'dinoblock:performUpdate' });
    if (response.state) state = response.state;
    if (response.ok) {
      setUpdateMessage(t(response.messageKey ?? 'popupUpdateUnpackedHelp'));
    } else {
      const key = response.messageKey ?? 'popupUpdateActionError';
      setUpdateMessage(t(key, [response.error ?? t('errorGeneric')]), true);
    }
    renderUpdate();
    const message = byId<HTMLElement>('update-action-message');
    if (response.ok && message) {
      message.classList.remove('hidden', 'error');
      message.textContent = t(response.messageKey ?? 'popupUpdateUnpackedHelp');
    }
  } catch (error) {
    setUpdateMessage(t('popupUpdateActionError', [error instanceof Error ? error.message : String(error)]), true);
  } finally {
    if (button) button.disabled = false;
  }
}

async function dismissUpdate(): Promise<void> {
  if (!state?.update.latest) return;
  const version = state.update.latest.version;
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:dismissUpdate', version });
    if (response.ok && response.state) state = response.state;
    else state.update = { ...state.update, dismissedVersion: version };
  } catch {
    state.update = { ...state.update, dismissedVersion: version };
  }
  notesOpen = false;
  renderUpdate();
}

function updateStateFromResponse(response: StateResponse): boolean {
  if (response.ok && response.state) {
    state = response.state;
    return true;
  }
  return false;
}

async function updateSettings(patch: Record<string, unknown>): Promise<void> {
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:updateSettings', patch });
    if (!updateStateFromResponse(response)) throw new Error(response.error ?? t('errorGeneric'));
    render();
  } catch (error) {
    render();
    showMessage(t('popupToggleError', [error instanceof Error ? error.message : String(error)]), 'error');
  }
}

async function updateSite(checked: boolean): Promise<void> {
  if (!state || !page.domain) return;
  try {
    const key = findSiteOverrideKey(page.domain, state.settings.siteOverrides) ?? page.domain;
    const existing = currentOverride();
    let next: SiteOverride | null;
    if (checked) {
      const rest: SiteOverride = { ...(existing ?? {}) };
      delete rest.enabled;
      next = Object.keys(rest).length ? rest : null;
    } else {
      next = { ...(existing ?? {}), enabled: false };
    }
    const response = await send<StateResponse>({ type: 'dinoblock:setSiteOverride', domain: key, override: next });
    if (!updateStateFromResponse(response)) throw new Error(response.error ?? t('errorGeneric'));
    render();
  } catch (error) {
    render();
    showMessage(t('popupSiteError', [error instanceof Error ? error.message : String(error)]), 'error');
  }
}

function bindToggle(id: string, handler: (checked: boolean) => Promise<void>): void {
  const input = byId<HTMLInputElement>(id);
  if (!input) return;
  input.addEventListener('change', () => {
    void handler(input.checked);
  });
}

function showLoadError(error: unknown): void {
  const banner = byId<HTMLElement>('error-banner');
  const text = byId<HTMLElement>('error-text');
  if (banner && text) {
    text.textContent = `${t('popupError')} ${error instanceof Error ? error.message : ''}`.trim();
    banner.classList.remove('hidden');
  }
  const card = byId<HTMLElement>('status-card');
  if (card) {
    card.classList.remove('status-active', 'status-disabled', 'status-paused');
    card.classList.add('status-neutral');
  }
  setText('status-title', t('popupError'));
  setText('status-sub', '');
}

async function load(): Promise<void> {
  const banner = byId<HTMLElement>('error-banner');
  banner?.classList.add('hidden');
  try {
    const response = await send<StateResponse>({ type: 'dinoblock:getState' });
    if (!response.ok || !response.state) throw new Error(response.error ?? t('errorGeneric'));
    state = response.state;
    page = { url: '', domain: null, supported: false };
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      page = {
        url: tab?.url ?? '',
        domain: hostnameFromUrl(tab?.url),
        supported: isSupportedPageUrl(tab?.url),
      };
    } catch {
      page = { url: '', domain: null, supported: false };
    }
    await initI18n(state.settings.language);
    applyI18n();
    initTheme(state.settings.theme);
    // Re-apply dynamic labels after the locale is loaded.
    const siteToggle = byId<HTMLInputElement>('site-toggle');
    if (siteToggle) siteToggle.setAttribute('data-i18n-aria-label', 'popupDisableSite');
    render();
  } catch (error) {
    showLoadError(error);
  }
}

async function init(): Promise<void> {
  await initI18n('auto');
  applyI18n();
  initTheme('system');

  byId<HTMLButtonElement>('open-settings')?.addEventListener('click', () => {
    void chrome.runtime.openOptionsPage();
    window.close();
  });
  byId<HTMLButtonElement>('retry-button')?.addEventListener('click', () => {
    void load();
  });

  bindToggle('toggle-ads', (checked) => updateSettings({ ads: { enabled: checked } }));
  bindToggle('toggle-youtube', (checked) => updateSettings({ youtube: { enabled: checked } }));
  bindToggle('toggle-cookies', (checked) => updateSettings({ cookies: { mode: checked ? 'auto' : 'disabled' } }));
  bindToggle('toggle-distractions', (checked) => updateSettings({ distractions: { enabled: checked } }));
  bindToggle('toggle-privacy', (checked) => updateSettings({ privacy: { enabled: checked } }));
  bindToggle('site-toggle', updateSite);

  byId<HTMLButtonElement>('update-download')?.addEventListener('click', () => void performUpdate());
  byId<HTMLButtonElement>('update-whats-new')?.addEventListener('click', () => {
    notesOpen = !notesOpen;
    renderUpdate();
  });
  byId<HTMLButtonElement>('update-later')?.addEventListener('click', () => void dismissUpdate());

  await load();
  void refreshUpdateInBackground();
}

void init();

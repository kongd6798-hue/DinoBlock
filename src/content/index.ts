import { normalizeSettings } from '../core/settings';
import type { ObservedEvent } from '../core/stats';
import type { Settings } from '../core/types';
import { CookieManager } from './cookies';
import { CosmeticEngine } from './cosmetic';
import { applyDetectionResistance } from './detection';
import { applyFingerprintProtection, applyGpcPreference } from './fingerprint';
import { computeEffective, isYouTubeHost } from './state';
import { YouTubeManager } from './youtube';

const FLUSH_DELAY_MS = 800;

function createBatcher() {
  const pending = { ads: 0, youtube: 0, distractions: 0, cookies: 0 };
  let timer: number | null = null;

  const flush = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    if (pending.ads === 0 && pending.youtube === 0 && pending.distractions === 0 && pending.cookies === 0) return;
    const batch = { ...pending };
    pending.ads = 0;
    pending.youtube = 0;
    pending.distractions = 0;
    pending.cookies = 0;
    try {
      void chrome.runtime.sendMessage({ type: 'dinoblock:event', batch }).catch(() => undefined);
    } catch {
      // The extension was reloaded; this content script is now orphaned.
    }
  };

  const add = (event: ObservedEvent & { cookies?: number }) => {
    pending.ads += Math.max(0, Math.floor(event.ads ?? 0));
    pending.youtube += Math.max(0, Math.floor(event.youtube ?? 0));
    pending.distractions += Math.max(0, Math.floor(event.distractions ?? 0));
    pending.cookies += Math.max(0, Math.floor(event.cookies ?? 0));
    if (timer === null) timer = window.setTimeout(flush, FLUSH_DELAY_MS);
  };

  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
  return { add, flush };
}

async function loadSettings(): Promise<Settings> {
  try {
    const stored = await chrome.storage.local.get('settings');
    return normalizeSettings(stored.settings);
  } catch {
    return normalizeSettings(undefined);
  }
}

async function main(): Promise<void> {
  const host = location.hostname.toLowerCase();
  const batcher = createBatcher();
  const cosmetic = new CosmeticEngine((event) => batcher.add(event));
  const cookies = new CookieManager((event) => batcher.add(event));
  const youtube = new YouTubeManager(() => batcher.add({ ads: 1, youtube: 1, cosmetic: 0 }));
  const isYouTube = isYouTubeHost(host);

  cosmetic.start();
  if (isYouTube) {
    youtube.start();
    window.addEventListener('dinoblock:youtube-blocked', () => {
      batcher.add({ ads: 1, youtube: 1, cosmetic: 0 });
    });
  }

  let currentSettings: Settings | null = null;

  const apply = (settings: Settings) => {
    currentSettings = settings;
    const state = computeEffective(settings, host);
    cosmetic.update(settings, state);
    cookies.update(state.cookieMode);
    applyFingerprintProtection(state.fingerprinting);
    applyGpcPreference(state.gpc);
    applyDetectionResistance(state.detectionResistance);
    if (isYouTube) {
      const root = document.documentElement;
      if (root) root.dataset.dinoblockYoutube = state.youtubeBlockRequests ? '1' : '0';
      youtube.update(state.youtube, state.youtubeSkip);
    }
  };

  const initial = await loadSettings();
  apply(initial);

  // Cookie banners can be inserted late without a DOM mutation we can rely on.
  window.setTimeout(() => cookies.schedule(0), 900);
  window.setTimeout(() => cookies.schedule(0), 2800);
  window.setTimeout(() => cookies.schedule(0), 6500);

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.settings) return;
      const next = normalizeSettings(changes.settings.newValue);
      if (currentSettings && JSON.stringify(next) === JSON.stringify(currentSettings)) return;
      apply(next);
    });
  } catch {
    // Ignore if the extension context is already gone.
  }
}

void main();

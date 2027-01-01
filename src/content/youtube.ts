export function isYouTubeAdShowing(classList: { contains: (token: string) => boolean }): boolean {
  return classList.contains('ad-showing') || classList.contains('ad-interrupting');
}

/**
 * Tell the page-world script whether ad metadata pruning is active.
 * State stays in memory; no page-visible DOM attribute is written.
 */
export function applyYouTubeConfig(enabled: boolean): void {
  try {
    window.dispatchEvent(new CustomEvent('dinoblock:youtube-config', { detail: { enabled } }));
  } catch {
    // Ignore pages that reject custom events.
  }
}

const SKIP_BUTTON_SELECTORS = [
  '.ytp-skip-ad-button',
  '.ytp-ad-skip-button-modern',
  '.ytp-ad-skip-button',
  'button[class*="ytp-skip-ad"]',
  'button[class*="ytp-ad-skip"]',
  '.ytp-ad-skip-button-slot button',
  '.ytp-ad-skip-button-container button',
  '#skip-button button',
  'button[id^="skip-button"]',
];

const OVERLAY_CLOSE_SELECTORS = [
  '.ytp-ad-overlay-close-button',
  '.ytp-ad-overlay-close-container',
  'button[class*="ytp-ad-overlay-close"]',
];

/**
 * YouTube ad handling:
 * - hide ad-specific slots and overlays (through the cosmetic engine),
 * - click YouTube's real "Skip Ad" and overlay close buttons when shown,
 * - never change the video playback rate or mute state, so a late ad never
 *   leaves normal playback stuck,
 * - never seek the video, reload the page, replace the player, or block googlevideo.com.
 */
export class YouTubeManager {
  private active = false;
  private autoSkip = true;
  private player: Element | null = null;
  private playerObserver: MutationObserver | null = null;
  private documentObserver: MutationObserver | null = null;
  private timer: number | null = null;
  private clickedThisAd = false;
  private lastSkipClick = 0;
  private lastOverlayClick = 0;
  private started = false;

  constructor(private readonly onSkip: () => void) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    const onNavigate = () => {
      this.player = null;
      this.clickedThisAd = false;
      this.lastSkipClick = 0;
      this.lastOverlayClick = 0;
      this.attach();
      this.schedule(150);
    };
    window.addEventListener('yt-navigate-finish', onNavigate);
    window.addEventListener('yt-page-data-updated', onNavigate);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onNavigate, { once: true });
    } else {
      onNavigate();
    }
  }

  update(active: boolean, autoSkip: boolean): void {
    this.active = active;
    this.autoSkip = autoSkip;
    if (!active) {
      this.playerObserver?.disconnect();
      this.documentObserver?.disconnect();
      this.playerObserver = null;
      this.documentObserver = null;
      this.player = null;
      this.clickedThisAd = false;
      this.lastSkipClick = 0;
      this.lastOverlayClick = 0;
      return;
    }
    this.attach();
    this.schedule(0);
  }

  private attach(): void {
    if (!this.active || !document.documentElement) return;
    const found = document.querySelector('#movie_player, .html5-video-player');
    if (found && found !== this.player) {
      this.player = found;
      this.clickedThisAd = false;
      this.lastSkipClick = 0;
      this.lastOverlayClick = 0;
      this.playerObserver?.disconnect();
      this.playerObserver = new MutationObserver(() => this.schedule(80));
      this.playerObserver.observe(found, {
        attributes: true,
        attributeFilter: ['class'],
        childList: true,
        subtree: true,
      });
      this.documentObserver?.disconnect();
      this.documentObserver = null;
    }
    if (!found && !this.documentObserver) {
      this.documentObserver = new MutationObserver(() => {
        const player = document.querySelector('#movie_player, .html5-video-player');
        if (player) {
          this.attach();
          this.schedule(80);
        }
      });
      this.documentObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  private schedule(delay: number): void {
    if (!this.active || this.timer !== null || document.hidden) return;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.check();
    }, delay);
  }

  private findClickable(selectors: string[]): HTMLElement | null {
    if (!this.player) return null;
    for (const selector of selectors) {
      let button: Element | null = null;
      try {
        button = this.player.querySelector(selector);
      } catch {
        button = null;
      }
      if (!button) continue;
      if ((button as HTMLButtonElement).disabled) continue;
      if (button.getAttribute('aria-disabled') === 'true') continue;
      if (typeof button.getClientRects === 'function' && button.getClientRects().length === 0) continue;
      return button as HTMLElement;
    }
    return null;
  }

  private check(): void {
    if (!this.active) return;
    const current = document.querySelector('#movie_player, .html5-video-player');
    if (current && current !== this.player) {
      this.attach();
      this.schedule(80);
      return;
    }
    if (!this.player) return;

    const adShowing = isYouTubeAdShowing(this.player.classList);
    if (!adShowing) {
      this.clickedThisAd = false;
      this.lastSkipClick = 0;
      this.lastOverlayClick = 0;
      return;
    }
    if (!this.autoSkip) return;

    const now = Date.now();
    if (now - this.lastOverlayClick >= 1000) {
      const close = this.findClickable(OVERLAY_CLOSE_SELECTORS);
      if (close) {
        this.lastOverlayClick = now;
        try {
          close.click();
        } catch {
          // Ignore stale DOM nodes.
        }
      }
    }

    if (now - this.lastSkipClick >= 500) {
      const button = this.findClickable(SKIP_BUTTON_SELECTORS);
      if (button) {
        this.lastSkipClick = now;
        try {
          button.click();
        } catch {
          // Ignore stale DOM nodes.
        }
        if (!this.clickedThisAd) {
          this.clickedThisAd = true;
          this.onSkip();
        }
      }
    }

    // Keep checking while an ad plays so a late Skip button or overlay close button is handled.
    this.schedule(300);
  }
}

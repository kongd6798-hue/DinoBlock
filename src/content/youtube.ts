export const YOUTUBE_AD_PLAYBACK_RATE = 16;

export function isYouTubeAdShowing(classList: { contains: (token: string) => boolean }): boolean {
  return classList.contains('ad-showing') || classList.contains('ad-interrupting');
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
 * - speed up and mute only while the player reports an ad, then restore playback,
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
  private wasAdShowing = false;
  private lastSkipClick = 0;
  private lastOverlayClick = 0;
  private originalPlaybackRate: number | null = null;
  private originalMuted: boolean | null = null;
  private started = false;

  constructor(private readonly onSkip: () => void) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    const onNavigate = () => {
      this.restoreAdPlayback();
      this.player = null;
      this.clickedThisAd = false;
      this.wasAdShowing = false;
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
      this.restoreAdPlayback();
      this.playerObserver?.disconnect();
      this.documentObserver?.disconnect();
      this.playerObserver = null;
      this.documentObserver = null;
      this.player = null;
      this.clickedThisAd = false;
      this.wasAdShowing = false;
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
      this.restoreAdPlayback();
      this.player = found;
      this.clickedThisAd = false;
      this.wasAdShowing = false;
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

  private accelerateAdPlayback(): void {
    if (!this.player) return;
    const video = this.player.querySelector('video.html5-main-video, video') as HTMLVideoElement | null;
    if (!video) return;
    if (this.originalPlaybackRate === null) {
      this.originalPlaybackRate =
        Number.isFinite(video.playbackRate) && video.playbackRate > 0 ? video.playbackRate : 1;
    }
    if (this.originalMuted === null) this.originalMuted = video.muted;
    try {
      if (video.playbackRate < YOUTUBE_AD_PLAYBACK_RATE) video.playbackRate = YOUTUBE_AD_PLAYBACK_RATE;
    } catch {
      // Ignore media element rate errors.
    }
    try {
      video.muted = true;
    } catch {
      // Ignore media element mute errors.
    }
  }

  private restoreAdPlayback(): void {
    const video = this.player?.querySelector('video.html5-main-video, video') as HTMLVideoElement | null;
    if (video) {
      if (this.originalPlaybackRate !== null) {
        try {
          video.playbackRate = this.originalPlaybackRate;
        } catch {
          // Ignore media element rate errors.
        }
      }
      if (this.originalMuted !== null) {
        try {
          video.muted = this.originalMuted;
        } catch {
          // Ignore media element mute errors.
        }
      }
    }
    this.originalPlaybackRate = null;
    this.originalMuted = null;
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
      if (this.wasAdShowing) this.restoreAdPlayback();
      this.wasAdShowing = false;
      this.clickedThisAd = false;
      this.lastSkipClick = 0;
      this.lastOverlayClick = 0;
      return;
    }
    this.wasAdShowing = true;
    if (!this.autoSkip) {
      this.restoreAdPlayback();
      return;
    }

    // Shorten ads that have no Skip button yet. Normal videos keep their own rate and mute state.
    this.accelerateAdPlayback();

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

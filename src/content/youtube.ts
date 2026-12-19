const SKIP_BUTTON_SELECTORS = [
  '.ytp-skip-ad-button',
  '.ytp-ad-skip-button-modern',
  '.ytp-ad-skip-button',
  'button[class*="ytp-skip-ad"]',
  'button[class*="ytp-ad-skip"]',
];

/**
 * YouTube ad handling is deliberately conservative:
 * - hide only ad-specific slots and overlays (through the cosmetic engine),
 * - click the real "Skip Ad" button when YouTube shows one,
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
  private started = false;

  constructor(private readonly onSkip: () => void) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    const onNavigate = () => {
      this.player = null;
      this.clickedThisAd = false;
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

  private check(): void {
    if (!this.active) return;
    const current = document.querySelector('#movie_player, .html5-video-player');
    if (current && current !== this.player) {
      this.attach();
      this.schedule(80);
      return;
    }
    if (!this.player) return;

    const adShowing =
      this.player.classList.contains('ad-showing') || this.player.classList.contains('ad-interrupting');
    if (!adShowing) {
      this.clickedThisAd = false;
      return;
    }
    if (!this.autoSkip || this.clickedThisAd) return;

    for (const selector of SKIP_BUTTON_SELECTORS) {
      let button: Element | null = null;
      try {
        button = this.player.querySelector(selector);
      } catch {
        button = null;
      }
      if (!button) continue;
      if ((button as HTMLButtonElement).disabled) continue;
      try {
        (button as HTMLElement).click();
      } catch {
        continue;
      }
      this.clickedThisAd = true;
      this.onSkip();
      return;
    }
  }
}

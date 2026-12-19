import { domainMatches } from '../core/domain';
import type { ObservedEvent } from '../core/stats';
import type { Settings } from '../core/types';
import { extractCosmeticRules, isSafeSelector } from '../filtering/parser';
import {
  AD_SELECTORS,
  DISTRACTION_GROUPS,
  POPUP_AD_SELECTORS,
  SPONSORED_SELECTORS,
  YOUTUBE_SELECTORS,
  type SelectorGroup,
} from '../filtering/selectors';
import type { EffectiveState } from './state';

const STYLE_ID = 'dinoblock-cosmetic-style';
const MARK_ATTR = 'data-dinoblock-hidden';

type CountCategory = 'ads' | 'youtube' | 'distractions';

function ruleApplies(
  rule: { domains: string[]; excludeDomains: string[] },
  host: string,
): boolean {
  if (rule.excludeDomains.some((domain) => domainMatches(host, domain))) return false;
  if (rule.domains.length === 0) return true;
  return rule.domains.some((domain) => domainMatches(host, domain));
}

function customCosmeticSelectors(settings: Settings, host: string): string[] {
  const { hide, exceptions } = extractCosmeticRules(settings.customRules);
  const out: string[] = [];
  for (const rule of hide) {
    if (!isSafeSelector(rule.selector) || !ruleApplies(rule, host)) continue;
    const excepted = exceptions.some(
      (exception) => exception.selector === rule.selector && ruleApplies(exception, host),
    );
    if (!excepted) out.push(rule.selector);
  }
  return out;
}

function buildGroups(settings: Settings, state: EffectiveState): SelectorGroup[] {
  const groups: SelectorGroup[] = [];
  if (state.adsDisplay) groups.push({ category: 'ads', selectors: AD_SELECTORS });
  if (state.adsPopups) groups.push({ category: 'ads', selectors: POPUP_AD_SELECTORS });
  if (state.adsSponsored) groups.push({ category: 'ads', selectors: SPONSORED_SELECTORS });
  if (state.ads) {
    const custom = customCosmeticSelectors(settings, state.host);
    if (custom.length) groups.push({ category: 'ads', selectors: custom });
  }
  if (state.youtubeHide) groups.push({ category: 'youtube', selectors: YOUTUBE_SELECTORS });
  if (state.distractions) {
    for (const [name, group] of Object.entries(DISTRACTION_GROUPS)) {
      if (state.distractionCategories[name]) groups.push(group);
    }
  }
  return groups;
}

function categoryOf(group: SelectorGroup): CountCategory {
  if (group.category === 'ads') return 'ads';
  if (group.category === 'youtube') return 'youtube';
  return 'distractions';
}

export class CosmeticEngine {
  private styleEl: HTMLStyleElement | null = null;
  private observer: MutationObserver | null = null;
  private timer: number | null = null;
  private lastScan = 0;
  private groups: SelectorGroup[] = [];
  private counted = new WeakSet<Element>();
  private started = false;

  constructor(
    private readonly onEvent: (event: ObservedEvent) => void,
    private readonly onCustomSelectors?: (selectors: string[]) => void,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;

    const root = document.documentElement;
    if (root) {
      this.observer = new MutationObserver((mutations) => {
        if (this.groups.length === 0) return;
        for (const mutation of mutations) {
          if (mutation.target === this.styleEl) continue;
          this.schedule(220);
          return;
        }
      });
      this.observer.observe(root, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.schedule(0), { once: true });
    }
    window.addEventListener('load', () => this.schedule(0), { once: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.schedule(0);
    });
    // Bounded late scans catch widgets inserted without a useful childList mutation.
    window.setTimeout(() => this.schedule(0), 1000);
    window.setTimeout(() => this.schedule(0), 3000);
    window.setTimeout(() => this.schedule(0), 6000);
  }

  update(settings: Settings, state: EffectiveState): void {
    const groups = buildGroups(settings, state);
    this.groups = groups;
    this.clearMarks();

    const customSelectors = groups.filter((g) => g.category === 'ads').flatMap((g) => g.selectors);
    this.onCustomSelectors?.(customSelectors);

    if (groups.length === 0) {
      this.removeStyle();
      return;
    }
    this.applyStyle();
    this.schedule(0);
  }

  private cssForGroups(): string {
    const seen = new Set<string>();
    const rules: string[] = [];
    for (const group of this.groups) {
      for (const selector of group.selectors) {
        if (seen.has(selector) || !isSafeSelector(selector)) continue;
        seen.add(selector);
        rules.push(`${selector}{display:none!important}`);
      }
    }
    return rules.join('\n');
  }

  private applyStyle(): void {
    const css = this.cssForGroups();
    if (!this.styleEl) {
      this.styleEl = document.createElement('style');
      this.styleEl.id = STYLE_ID;
      (document.head ?? document.documentElement)?.appendChild(this.styleEl);
    }
    if (this.styleEl.textContent !== css) this.styleEl.textContent = css;
  }

  private removeStyle(): void {
    this.styleEl?.remove();
    this.styleEl = null;
  }

  private clearMarks(): void {
    if (!document.documentElement) return;
    for (const el of document.querySelectorAll(`[${MARK_ATTR}]`)) {
      el.removeAttribute(MARK_ATTR);
    }
  }

  private schedule(delay: number): void {
    if (this.timer !== null || this.groups.length === 0 || document.hidden) return;
    const sinceLast = Date.now() - this.lastScan;
    const wait = Math.max(delay, sinceLast < 500 ? 500 - sinceLast : 0);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.scan();
    }, wait);
  }

  private scan(): void {
    if (this.groups.length === 0 || document.hidden || !document.documentElement) return;
    this.lastScan = Date.now();

    let ads = 0;
    let youtube = 0;
    let distractions = 0;

    for (const group of this.groups) {
      const category = categoryOf(group);
      for (const selector of group.selectors) {
        let matches: NodeListOf<Element>;
        try {
          matches = document.querySelectorAll(selector);
        } catch {
          continue;
        }
        for (const el of matches) {
          if (el === document.documentElement || el === document.body) continue;
          if (el.hasAttribute(MARK_ATTR)) continue;
          el.setAttribute(MARK_ATTR, '1');
          if (this.counted.has(el)) continue;
          this.counted.add(el);
          if (category === 'ads') ads += 1;
          else if (category === 'youtube') youtube += 1;
          else distractions += 1;
        }
      }
    }

    if (ads > 0 || youtube > 0 || distractions > 0) {
      this.onEvent({ ads: ads + youtube, youtube, distractions });
    }
  }
}

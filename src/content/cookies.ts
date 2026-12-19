import type { CookieMode } from '../core/types';
import { COOKIE_BUTTON_SELECTORS, COOKIE_CONTAINER_SELECTORS } from '../filtering/selectors';

const MAX_CLICKS_PER_PAGE = 10;

/**
 * Only explicit reject/decline/necessary buttons match. Accept-like labels are never in this list.
 * The expressions are anchored so labels such as "Manage preferences" or "Accept all" cannot match.
 */
const REJECT_LABEL_RE = new RegExp(
  '^(?:' +
    [
      'reject(?:\\s+(?:all|optional|non-essential))?(?:\\s+cookies)?',
      'decline(?:\\s+(?:all|optional|non-essential))?(?:\\s+cookies)?',
      'refuse(?:\\s+(?:all|optional|non-essential))?(?:\\s+cookies)?',
      'deny(?:\\s+all)?',
      'accept\\s+only\\s+(?:necessary|essential|required)(?:\\s+cookies)?',
      'only\\s+(?:necessary|essential|required)(?:\\s+cookies)?',
      '(?:necessary|essential|required)\\s+only(?:\\s+cookies)?',
      'use\\s+(?:only\\s+)?(?:necessary|essential)(?:\\s+cookies)?(?:\\s+only)?',
      'continue\\s+without\\s+accepting',
      'no\\s+thanks',
      'alle\\s+ablehnen',
      'ablehnen',
      'tout\\s+refuser',
      'refuser',
      'rechazar(?:\\s+todo)?',
      'rejeitar\\s+tudo',
      'alles\\s+weigeren',
      'weigeren',
      'odrzu[cć]\\s+wszystko',
      'rifiuta(?:\\s+tutto)?',
      'nega(?:\\s+tutto)?',
      'solo\\s+(?:necessari|essenziali)',
      'solo\\s+necessari',
      'continua\\s+senza\\s+accettare',
    ].join('|') +
    ')$',
  'i',
);

export function isRejectLabel(text: string): boolean {
  return REJECT_LABEL_RE.test(text.replace(/\s+/g, ' ').trim());
}

function queryAllSafe(root: ParentNode, selectors: string[]): Element[] {
  const out: Element[] = [];
  const seen = new Set<Element>();
  for (const selector of selectors) {
    try {
      for (const el of root.querySelectorAll(selector)) {
        if (!seen.has(el)) {
          seen.add(el);
          out.push(el);
        }
      }
    } catch {
      // Ignore a selector that a browser version does not understand.
    }
  }
  return out;
}

function isVisible(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function labelFor(el: Element): string[] {
  const labels: string[] = [];
  const text = el.textContent ?? '';
  if (text.trim()) labels.push(text);
  const aria = el.getAttribute('aria-label');
  if (aria) labels.push(aria);
  const title = el.getAttribute('title');
  if (title) labels.push(title);
  if (el instanceof HTMLInputElement) {
    if (el.value) labels.push(el.value);
    if (el.getAttribute('aria-label')) labels.push(el.getAttribute('aria-label') ?? '');
  }
  return labels.map((value) => value.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

export class CookieManager {
  private mode: CookieMode = 'disabled';
  private timer: number | null = null;
  private clicks = 0;
  private handledContainers = new WeakSet<Element>();
  private handledButtons = new WeakSet<Element>();

  constructor(private readonly onEvent: (event: { cookies: number }) => void) {}

  update(mode: CookieMode): void {
    this.mode = mode;
    if (mode === 'auto') this.schedule(300);
  }

  schedule(delay: number): void {
    if (this.mode !== 'auto' || this.timer !== null || document.hidden) return;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.scan();
    }, delay);
  }

  scan(): void {
    if (this.mode !== 'auto' || document.hidden || !document.documentElement) return;
    if (this.clicks >= MAX_CLICKS_PER_PAGE) return;

    const containers = queryAllSafe(document, COOKIE_CONTAINER_SELECTORS);
    for (const container of containers) {
      if (this.handledContainers.has(container) || !isVisible(container)) continue;

      const button = this.findRejectButton(container);
      if (!button) continue;

      this.handledContainers.add(container);
      this.handledButtons.add(button);
      try {
        (button as HTMLElement).click();
      } catch {
        continue;
      }
      this.clicks += 1;
      this.onEvent({ cookies: 1 });
      // Some consent tools show a second layer after the first rejection.
      this.schedule(700);
      break;
    }
  }

  private findRejectButton(container: Element): Element | null {
    const specific = queryAllSafe(container, COOKIE_BUTTON_SELECTORS);
    for (const button of specific) {
      if (!this.handledButtons.has(button) && isVisible(button)) return button;
    }

    const candidates = queryAllSafe(container, [
      'button',
      'a',
      '[role="button"]',
      'input[type="button"]',
      'input[type="submit"]',
    ]);
    for (const candidate of candidates) {
      if (this.handledButtons.has(candidate) || !isVisible(candidate)) continue;
      if (candidate.hasAttribute('disabled')) continue;
      if (labelFor(candidate).some(isRejectLabel)) return candidate;
    }
    return null;
  }
}

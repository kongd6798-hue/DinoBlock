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
      'alle\\s+cookies\\s+ablehnen',
      'ablehnen',
      'nur\\s+(?:notwendige|essenzielle|erforderliche)(?:\\s+cookies)?',
      'tout\\s+refuser',
      'refuser(?:\\s+tous\\s+les\\s+cookies)?',
      'continuer\\s+sans\\s+accepter',
      'uniquement\\s+les\\s+cookies\\s+(?:essentiels|nécessaires)',
      'rechazar(?:\\s+todo|\\s+todas\\s+las\\s+cookies)?',
      'solo\\s+(?:las\\s+)?(?:esenciales|necesarias)',
      'continuar\\s+sin\\s+aceptar',
      'rejeitar\\s+tudo',
      'rejeitar\\s+todos\\s+os\\s+cookies',
      'apenas\\s+(?:essenciais|necessários)',
      'continuar\\s+sem\\s+aceitar',
      'alles\\s+weigeren',
      'alle\\s+cookies\\s+weigeren',
      'weigeren',
      'alleen\\s+(?:noodzakelijke|noodzakelijk)(?:\\s+cookies)?',
      'odrzu[cć]\\s+wszystko',
      'odrzu[cć]\\s+wszystkie',
      'tylko\\s+niezbędne',
      'rifiuta(?:\\s+tutto|\\s+tutti)?',
      'rifiuta\\s+tutti\\s+i\\s+cookie',
      'nega(?:\\s+tutto)?',
      'solo\\s+(?:necessari|essenziali)',
      'continua\\s+senza\\s+accettare',
      'avvisa\\s+alla',
      'endast\\s+nödvändiga',
      'afvis\\s+alle',
      'kun\\s+nødvendige',
      'avvis\\s+alle',
      'hylkää\\s+kaikki',
      'vain\\s+välttämättömät',
      'odmítnout\\s+vše',
      'pouze\\s+nezbytné',
      'összes\\s+elutasítása',
      'csak\\s+a\\s+szükséges',
      'respinge\\s+tot',
      'doar\\s+esențiale',
      'tümünü\\s+reddet',
      'yalnızca\\s+gerekli',
      'i\\s+decline',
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

/**
 * Collect the document and open shadow roots inside it. Consent banners built as web components
 * place their container in a shadow root, where document.querySelectorAll cannot reach it.
 */
function consentScopes(root: Document): ParentNode[] {
  const scopes: ParentNode[] = [root];
  const queue: Array<{ node: ParentNode; depth: number }> = [{ node: root, depth: 0 }];
  let visited = 0;
  while (queue.length > 0 && scopes.length < 50) {
    const current = queue.shift();
    if (!current) break;
    let elements: NodeListOf<Element>;
    try {
      elements = current.node.querySelectorAll('*');
    } catch {
      continue;
    }
    for (const el of elements) {
      visited += 1;
      if (visited > 3000) return scopes;
      const shadow = el.shadowRoot;
      if (!shadow || current.depth >= 3) continue;
      scopes.push(shadow);
      queue.push({ node: shadow, depth: current.depth + 1 });
    }
  }
  return scopes;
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

    const seenContainers = new Set<Element>();
    for (const scope of consentScopes(document)) {
      const containers = queryAllSafe(scope, COOKIE_CONTAINER_SELECTORS);
      for (const container of containers) {
        if (seenContainers.has(container)) continue;
        seenContainers.add(container);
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
        return;
      }
    }
  }

  private findRejectButton(container: Element): Element | null {
    const scopes: ParentNode[] = [container];
    const shadow = container.shadowRoot;
    if (shadow) scopes.push(shadow);
    for (const scope of scopes) {
      const specific = queryAllSafe(scope, COOKIE_BUTTON_SELECTORS);
      for (const button of specific) {
        if (!this.handledButtons.has(button) && isVisible(button)) return button;
      }
    }

    for (const scope of scopes) {
      const candidates = queryAllSafe(scope, [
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
    }
    return null;
  }
}

/**
 * Optional adblock-detection resistance for common bait elements.
 *
 * Runs in the page world at document_start. While the content script marks detection
 * resistance as active, hidden bait elements (display: none) report plausible visible metrics
 * and styles. Normal page elements keep their real values. The CSS hiding of ad slots does not
 * change, so users still do not see the ads.
 *
 * This covers scripted bait checks only. It is not a general anti-detection guarantee.
 */

import {
  DETECTION_FAKE_HEIGHT,
  DETECTION_FAKE_STYLE,
  DETECTION_FAKE_WIDTH,
  isDetectionBait,
} from '../core/detection';

const MARKER = 'dinoblockDetection';
const EVENT = 'dinoblock:detection';

let installed = false;

function isActive(): boolean {
  try {
    return document.documentElement?.dataset[MARKER] === '1';
  } catch {
    return false;
  }
}

function fakeRect(): DOMRect {
  const rect = {
    x: 0,
    y: 0,
    width: DETECTION_FAKE_WIDTH,
    height: DETECTION_FAKE_HEIGHT,
    top: 0,
    left: 0,
    right: DETECTION_FAKE_WIDTH,
    bottom: DETECTION_FAKE_HEIGHT,
    toJSON() {
      return {
        x: 0,
        y: 0,
        width: DETECTION_FAKE_WIDTH,
        height: DETECTION_FAKE_HEIGHT,
        top: 0,
        left: 0,
        right: DETECTION_FAKE_WIDTH,
        bottom: DETECTION_FAKE_HEIGHT,
      };
    },
  };
  return rect as DOMRect;
}

function install(): void {
  if (installed) return;
  installed = true;

  const originalGetComputedStyle = window.getComputedStyle.bind(window);

  const isHiddenBait = (element: Element): boolean => {
    if (!isActive()) return false;
    try {
      if (originalGetComputedStyle(element).display !== 'none') return false;
    } catch {
      return false;
    }
    return isDetectionBait(element);
  };

  const patchMetric = (
    proto: object | undefined,
    property: string,
    fake: (element: Element) => unknown,
  ): void => {
    if (!proto) return;
    const descriptor = Object.getOwnPropertyDescriptor(proto, property);
    if (!descriptor || typeof descriptor.get !== 'function') return;
    const original = descriptor.get;
    try {
      Object.defineProperty(proto, property, {
        configurable: true,
        enumerable: descriptor.enumerable,
        get(this: Element) {
          const value = original.call(this);
          if (value !== 0 && value !== null && value !== undefined) return value;
          if (isHiddenBait(this)) return fake(this);
          return value;
        },
      });
    } catch {
      // Ignore a browser that does not allow redefining this property.
    }
  };

  patchMetric(HTMLElement.prototype, 'offsetWidth', () => DETECTION_FAKE_WIDTH);
  patchMetric(HTMLElement.prototype, 'offsetHeight', () => DETECTION_FAKE_HEIGHT);
  patchMetric(HTMLElement.prototype, 'clientWidth', () => DETECTION_FAKE_WIDTH);
  patchMetric(HTMLElement.prototype, 'clientHeight', () => DETECTION_FAKE_HEIGHT);
  patchMetric(HTMLElement.prototype, 'offsetParent', (element) => element.parentElement ?? document.body);
  if (typeof Element !== 'undefined') {
    patchMetric(Element.prototype, 'clientWidth', () => DETECTION_FAKE_WIDTH);
    patchMetric(Element.prototype, 'clientHeight', () => DETECTION_FAKE_HEIGHT);
  }

  const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
  if (typeof originalGetBoundingClientRect === 'function') {
    try {
      Element.prototype.getBoundingClientRect = function patchedGetBoundingClientRect(
        this: Element,
      ): DOMRect {
        const rect = originalGetBoundingClientRect.call(this);
        if (rect.width > 0 || rect.height > 0) return rect;
        if (isHiddenBait(this)) return fakeRect();
        return rect;
      } as typeof Element.prototype.getBoundingClientRect;
    } catch {
      // Ignore a browser that does not allow overriding this method.
    }
  }

  const originalGetClientRects = Element.prototype.getClientRects;
  if (typeof originalGetClientRects === 'function') {
    try {
      Element.prototype.getClientRects = function patchedGetClientRects(
        this: Element,
      ): DOMRectList {
        const rects = originalGetClientRects.call(this);
        if (rects.length > 0) return rects;
        if (isHiddenBait(this)) return [fakeRect()] as unknown as DOMRectList;
        return rects;
      } as typeof Element.prototype.getClientRects;
    } catch {
      // Ignore a browser that does not allow overriding this method.
    }
  }

  if (typeof (Element.prototype as unknown as { checkVisibility?: unknown }).checkVisibility === 'function') {
    const originalCheckVisibility = (
      Element.prototype as unknown as { checkVisibility: (...args: unknown[]) => boolean }
    ).checkVisibility;
    try {
      (Element.prototype as unknown as { checkVisibility: (...args: unknown[]) => boolean }).checkVisibility =
        function patchedCheckVisibility(this: Element, ...args: unknown[]): boolean {
          if (originalCheckVisibility.apply(this, args)) return true;
          return isHiddenBait(this);
        };
    } catch {
      // Ignore a browser that does not allow overriding this method.
    }
  }

  try {
    window.getComputedStyle = function patchedGetComputedStyle(
      element: Element,
      pseudoElement?: string | null,
    ): CSSStyleDeclaration {
      const style = originalGetComputedStyle(element, pseudoElement ?? undefined);
      if (pseudoElement || style.display !== 'none' || !isActive() || !isDetectionBait(element)) {
        return style;
      }
      const fake = DETECTION_FAKE_STYLE;
      return new Proxy(style, {
        get(target, property) {
          if (property === 'getPropertyValue') {
            return (name: string) => {
              const key = String(name).toLowerCase();
              if (key in fake) return fake[key] ?? '';
              return target.getPropertyValue(name);
            };
          }
          if (typeof property === 'string' && property in fake) return fake[property];
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    } as typeof window.getComputedStyle;
  } catch {
    // Ignore a browser that does not allow overriding getComputedStyle.
  }
}

window.addEventListener(EVENT, (event) => {
  const detail = (event as CustomEvent<{ enabled?: unknown }>).detail;
  if (detail?.enabled === true) install();
});

try {
  if (document.documentElement?.dataset[MARKER] === '1') install();
} catch {
  // Ignore pages without a normal document element.
}

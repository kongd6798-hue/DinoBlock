/**
 * Adblock-detection resistance helpers.
 *
 * The list contains known bait elements that adblock-detection scripts insert into a page and
 * then check for "display: none" or zero size. DinoBlock only hides these elements visually.
 * When detection resistance is on, the page-world helper reports plausible visible metrics for
 * those hidden bait elements, so a detector that probes them does not conclude that an ad
 * blocker is active.
 *
 * This is a narrow measure against scripted bait checks. It does not hide the extension from
 * every detection method and does not promise adblock invisibility.
 */

export const DETECTION_BAIT_SELECTORS: string[] = [
  '.adsbox',
  '.ad-banner',
  '.ad-banner-300x250',
  '.ad-banner-bottom',
  '.ad-banner-leader',
  '.ad-banner-top',
  '.ad-placeholder',
  '.ad-slot',
  '.ad-unit',
  '.ad-widget',
  '.ad300x250',
  '.adbox-300x250',
  '.adbox-468x60',
  '.advertisement',
  '.adsbygoogle',
  'ins.adsbygoogle',
  '.ad-block-test',
  '.adblock-test',
  '.adblock-warning',
  '.adblock-detected',
  '.adsense',
  '.adbanner',
  '.adbox',
  '.ad-badge',
  '.adlabel',
  '.adText',
  '.adWrapper',
  '.pub_300x250',
  '.pub_300x251',
  '.text-ad',
  '.text_ad',
  '.textad',
  '.sponsored-ad',
  '#ad',
  '#ad-banner',
  '#adbanner',
  '#ad-container',
  '#ad-leaderboard',
  '#ad-top',
  '#ad-wrapper',
  '#ads',
  '#adsbox',
  '#adsense',
  '#adunit',
  '#ad7280',
  '#ad-placement',
  '#advert',
  '#advertisement',
  '[id^="ad-banner"]',
  '[id^="google_ads"]',
  '[id^="div-gpt-ad"]',
  '[class^="ad-banner"]',
  '[class*="ad-banner"]',
  '[data-ad-slot]',
  '[data-ad-client]',
];

export const DETECTION_BAIT_SELECTOR = DETECTION_BAIT_SELECTORS.join(',');

export const DETECTION_FAKE_STYLE: Record<string, string> = {
  display: 'block',
  visibility: 'visible',
  opacity: '1',
  width: '300px',
  height: '250px',
};

export const DETECTION_FAKE_WIDTH = 300;
export const DETECTION_FAKE_HEIGHT = 250;

/** Return true when an element matches a known adblock-detection bait selector. */
export function isDetectionBait(element: { matches?: (selector: string) => boolean } | null | undefined): boolean {
  if (!element || typeof element.matches !== 'function') return false;
  try {
    return element.matches(DETECTION_BAIT_SELECTOR);
  } catch {
    return false;
  }
}

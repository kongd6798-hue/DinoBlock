/**
 * Cosmetic selector data. Every selector must be a plain CSS selector that hides the matched
 * element. Selectors are intentionally specific; generic role="dialog" or modal selectors are
 * never used because they can hide sign-in, security, or payment dialogs.
 */

export const AD_SELECTORS: string[] = [
  '.ad-banner',
  '.adsbox',
  '.pub_300x250',
  '.text-ad',
  '#ad',
  '.advertisement',
  '.ad-container',
  '.ad-slot',
  '.ad-wrapper',
  '.ad-placeholder',
  '.ad-unit',
  '.ad-zone',
  '.banner-ad',
  '.sidebar-ad',
  '.sticky-ad',
  '.sticky-ad-container',
  '.anchor-ad',
  '.sticky-footer-ad',
  '.bottom-ad-unit',
  '.floating-ad',
  '.video-ad',
  '.video-ad-container',
  '.player-ad-wrapper',
  '.ad-video-slot',
  '.ima-ad-container',
  '.outstream-ad',
  '.affiliate-ad',
  '.affiliate-link-container',
  '.partner-links',
  '.sponsored-links',
  '.native-ad',
  '.adsbygoogle',
  'ins.adsbygoogle',
  '[id^="google_ads_iframe"]',
  '[data-ad-slot]',
  '[data-ad-client]',
  '[aria-label="Advertisement"]',
  '[aria-label="Advertising"]',
  'iframe[src*="doubleclick.net"]',
  'iframe[src*="googlesyndication.com"]',
  'iframe[src*="adservice"]',
  'iframe[src*="amazon-adsystem.com"]',
];

export const POPUP_AD_SELECTORS: string[] = [
  '.popup-ad',
  '.interstitial-ad',
  '.fullscreen-ad',
];

export const SPONSORED_SELECTORS: string[] = [
  '.sponsored-post',
  '.sponsored-card',
  '.sponsored-listing',
  '.sponsored-content',
  '.native-ad',
  '.promoted-content',
  '.promoted-post',
  '[data-sponsored="true"]',
  '.OUTBRAIN',
  '.trc_rbox',
  '[id^="taboola-"]',
  '[class*="taboola"]',
];

export const YOUTUBE_SELECTORS: string[] = [
  '#masthead-ad',
  'ytd-banner-promo-renderer',
  'ytd-statement-banner-renderer',
  'ytd-display-ad-renderer',
  'ytd-promoted-sparkles-web-renderer',
  'ytd-promoted-video-renderer',
  'ytd-ad-slot-renderer',
  'ytd-in-feed-ad-layout-renderer',
  'ytd-companion-slot-renderer',
  'ytd-action-companion-ad-renderer',
  'ytd-primetime-promo-renderer',
  'ytd-rich-item-renderer:has(ytd-ad-slot-renderer)',
  'ytd-rich-section-renderer:has(ytd-statement-banner-renderer)',
  'ytd-reel-video-renderer:has(ytd-ad-slot-renderer)',
  '#player-ads',
  '#panels-full-bleed-container ytd-ad-slot-renderer',
  '.ytp-ad-overlay-container',
  '.ytp-ad-image-overlay',
  '.ytp-ad-text-overlay',
  '.ytp-ad-player-overlay',
  '.ytp-ad-player-overlay-layout',
  '.ytp-ad-survey',
];

export const NEWSLETTER_SELECTORS: string[] = [
  '.newsletter-popup',
  '.newsletter-modal',
  '.newsletter-overlay',
  '[id*="newsletter"][class*="popup"]',
  '[class*="newsletter"][class*="modal"]',
  '[class*="newsletter"][class*="overlay"]',
  '[class*="subscribe"][class*="popup"]',
  '[class*="subscribe"][class*="modal"]',
  '[id*="newsletter"][role="dialog"]',
];

export const POPUP_SELECTORS: string[] = [
  '.exit-intent-popup',
  '.exit-popup',
  '.promo-popup',
  '.discount-popup',
  '.offer-popup',
  '.sales-popup',
  '.marketing-popup',
  '[id*="exit-intent"]',
  '[class*="exit-intent"]',
  '[class*="promo-popup"]',
  '[class*="discount-popup"]',
];

export const SOCIAL_SELECTORS: string[] = [
  '.social-widget',
  '.social-share',
  '.share-buttons',
  '.social-buttons',
  '.social-follow',
  '.fb-like',
  '.twitter-follow-button',
  '.linkedin-share-button',
  '.pinterest-share-button',
  '[class*="addthis"]',
  '[class*="sharethis"]',
  'iframe[src*="facebook.com/plugins"]',
  'iframe[src*="platform.twitter.com"]',
  'iframe[src*="instagram.com/embed"]',
  'iframe[src*="linkedin.com/embed"]',
];

export const PROMO_SELECTORS: string[] = [
  '.promo-overlay',
  '.promotional-overlay',
  '.promo-banner',
  '.promo-bar',
  '.sale-banner',
  '.discount-banner',
  '.offer-banner',
  '.sticky-promo',
  '.floating-promo',
  '[class*="promo-overlay"]',
  '[id*="promo-banner"]',
];

export const NOTIFICATION_SELECTORS: string[] = [
  '.notification-prompt',
  '.push-notification-prompt',
  '.web-push-prompt',
  '[id*="push-notification"]',
  '[class*="push-notification"]',
  '[class*="notification-permission"]',
  '[class*="notification-prompt"]',
];

export const COOKIE_CONTAINER_SELECTORS: string[] = [
  '#onetrust-banner-sdk',
  '#onetrust-consent-sdk',
  '#CybotCookiebotDialog',
  '.qc-cmp2-container',
  '#didomi-notice',
  '.didomi-popup-container',
  '#truste-consent-track',
  '.truste-consent-content',
  '[id*="cookie-banner" i]',
  '[id*="cookie-notice" i]',
  '[id*="cookie-consent" i]',
  '[class*="cookie-banner" i]',
  '[class*="cookie-notice" i]',
  '[class*="cookie-consent" i]',
  '[id*="consent-banner" i]',
  '[class*="consent-banner" i]',
  '[id*="gdpr-banner" i]',
  '[class*="gdpr-banner" i]',
  '[id*="privacy-banner" i]',
  '[class*="privacy-banner" i]',
  '[id*="ccpa-banner" i]',
  '[class*="ccpa-banner" i]',
  '.message-component',
  '[class*="sp-message"]',
];

export const COOKIE_BUTTON_SELECTORS: string[] = [
  '#onetrust-reject-all-handler',
  '#onetrust-reject-all-handler button',
  '#CybotCookiebotDialogBodyButtonDecline',
  '#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll',
  'button[data-tid="banner-decline"]',
  '#didomi-notice-disagree-button',
  'button[data-testid="disagree-button"]',
  '#truste-consent-required',
];

export interface SelectorGroup {
  category: 'ads' | 'youtube' | 'newsletter' | 'popups' | 'social' | 'promos' | 'notifications';
  selectors: string[];
}

export const AD_GROUPS: SelectorGroup[] = [
  { category: 'ads', selectors: AD_SELECTORS },
  { category: 'ads', selectors: POPUP_AD_SELECTORS },
  { category: 'ads', selectors: SPONSORED_SELECTORS },
];

export const YOUTUBE_GROUP: SelectorGroup = { category: 'youtube', selectors: YOUTUBE_SELECTORS };

export const DISTRACTION_GROUPS: Record<string, SelectorGroup> = {
  newsletter: { category: 'newsletter', selectors: NEWSLETTER_SELECTORS },
  popups: { category: 'popups', selectors: POPUP_SELECTORS },
  social: { category: 'social', selectors: SOCIAL_SELECTORS },
  promos: { category: 'promos', selectors: PROMO_SELECTORS },
  notifications: { category: 'notifications', selectors: NOTIFICATION_SELECTORS },
};

export const ALL_COSMETIC_SELECTORS: string[] = [
  ...AD_SELECTORS,
  ...POPUP_AD_SELECTORS,
  ...SPONSORED_SELECTORS,
  ...YOUTUBE_SELECTORS,
  ...NEWSLETTER_SELECTORS,
  ...POPUP_SELECTORS,
  ...SOCIAL_SELECTORS,
  ...PROMO_SELECTORS,
  ...NOTIFICATION_SELECTORS,
];

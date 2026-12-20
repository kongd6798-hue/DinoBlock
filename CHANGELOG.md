# Changelog

## 1.3.0

Expanded privacy and tracking protection after auditing the Super Adblock Test benchmark and v1.2.0 results.

- Added curated filtering domains and rulesets for affiliate tracking, email marketing trackers, live chat widgets, consent manager scripts, A/B testing, identity resolution, fingerprinting, error tracking, cryptominers, social trackers, video ad servers, and OEM telemetry. Bundled rules increased from 228 to 400.
- Added `email` ruleset (enabled by default), optional `livechat` ruleset (off by default), and optional `consent` ruleset (off by default). Each has per-site privacy exception coverage.
- Blocked popup ad domains for subresource requests as well as main-frame popups.
- Kept `s.youtube.com`, `redirector.googlevideo.com`, and `ssl.p.jwpcdn.com` unblocked to preserve YouTube and JW Player playback.
- Added Global Privacy Control as an explicit, off-by-default user setting. When enabled, it sets `navigator.globalPrivacyControl` and adds a dynamic `Sec-GPC: 1` request header rule. The header needs optional HTTPS host access; Chrome prompts for it.
- Improved cookie consent rejection with more known CMP containers and buttons, open shadow-root support, and more multilingual reject labels. Accept-like labels are still rejected by the anchored allow-list.
- Updated Chrome Privacy Sandbox guidance: Chrome 153 deprecated Topics, Protected Audience, Attribution Reporting, and related APIs, with removal planned for later Chrome versions. DinoBlock does not override browser APIs.
- Updated README, FEATURES, TESTING, LIMITATIONS, ARCHITECTURE, options text, locales, and documentation for v1.3.0 and measured results.
- Measured in Playwright Chromium 161: Super Adblock Test 95% default (465/482) and 99% with consent and live-chat options on (479/482); TurtleCute 100% (130/130); Maurizio Fonte network 29/29, cosmetic 8/8, device telemetry 25/25; AdBlockBench 83/100 default and 94/100 with optional fingerprinting and GPC (network 100, cosmetic 100, API 65; only Privacy Sandbox APIs still leaked).
- Added unit and end-to-end tests for new rules, optional rulesets, site privacy exceptions, GPC JavaScript behavior and header-rule creation, shadow-DOM consent buttons, and multilingual reject labels.

## 1.2.0

Expanded real filtering coverage and privacy documentation after v1.1.0 benchmark audit.

- Added curated ad and tracker domains for confirmed gaps: Amazon ad analytics, AdColony, Freshworks Freshmarketer, Lucky Orange, Bugsnag, Sentry, LinkedIn, Reddit, TikTok, Twitter/X, Pinterest, Yahoo, Yandex, Unity Ads, and device-maker telemetry endpoints requested by web content.
- Added `ads.youtube.com` to ad and YouTube rulesets.
- Added precise regex script-path rules for `ads.js` and `pagead.js`. They match exact script filenames without matching names such as `downloads.js`.
- Extended filter entries and static/dynamic rule builders to support regex filters, including per-site ad exceptions for regex rules.
- Expanded unit and end-to-end tests for new tracker domains, regex script rules, decoy script allowance, cookie rejection, and consistent optional fingerprinting readbacks.
- Documented evaluated but unsupported fingerprinting surfaces: canvas `toDataURL`/`toBlob`, WebGL, fonts, hardware, and screen metrics.
- Added clearer browser-level guidance for Chrome Ad privacy settings and Global Privacy Control limits.
- Updated benchmark documentation with v1.2.0 measurements: AdBlockBench 83/100 default and 92/100 with optional fingerprinting; TurtleCute 100% (from 35%); Maurizio Fonte network 29/29, cosmetic 8/8, device telemetry list coverage 22/25.

## 1.1.0

Targeted network, cosmetic, and optional fingerprinting improvements based on AdBlockBench 1.1.0 results.

- Added cosmetic selectors for video pre-roll, sticky anchor, and affiliate ad containers.
- Added the `openfpcdn.io` domain for FingerprintJS scripts.
- Added targeted third-party privacy path rules for `/analytics/collect`, `/matomo.js`, and `/matomo.php`.
- Added optional experimental fingerprinting protection for canvas and audio readbacks. It is off by default and has per-site exceptions.
- Added browser-level documentation for Privacy Sandbox and Global Privacy Control limits.
- Expanded unit and end-to-end regression tests for dynamic cosmetic elements, privacy path rules, decoys, and optional fingerprinting protection.
- Updated benchmark results and limitation documentation.

## 1.0.1

Targeted filtering improvements from the v1.0.0 benchmark audit.

- Added network rules for eight browser tracker and advertising endpoints that previously passed.
- Added cosmetic selectors for four benchmark ad boxes.
- Added regression coverage for the new selectors and domains.

## 1.0.0

Initial DinoBlock release.

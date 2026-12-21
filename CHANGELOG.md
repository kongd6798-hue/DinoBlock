# Changelog

## 1.5.0

Stronger YouTube ad blocking at the source and removal of ad speed-up and mute so a late ad cannot stall playback. No new network rules; bundled rules stay at 410.

- Added a packaged MAIN-world YouTube script (`youtube-page.ts`) loaded at `document_start`. It removes ad metadata (`adPlacements`, `playerAds`, `adSlots`, `adBreakHeartbeatParams`) from `ytInitialPlayerResponse`, parsed JSON, and fetched or XHR InnerTube responses, removes Shorts ad entries, and adds `"isInlinePlaybackNoAd":true` to outgoing player requests. It is gated by the existing "Block YouTube ad requests" setting and never touches video streams or normal video data.
- Added pure helpers in `core/youtube-prune.ts` and unit tests for ad-metadata pruning, player-response wrappers, prefetch data, Shorts ad entries, and request flagging. Extended the E2E matrix with a packaged `youtube-page.js` test and updated the synthetic YouTube ad checks.
- Removed the YouTube ad speed-up and mute fallback. An ad that still appears is dismissed only with YouTube's own Skip Ad or overlay close button. DinoBlock never changes playback rate, mutes, seeks, reloads the player, or blocks `googlevideo.com` streams.
- Updated options text, locales, documentation, README, FEATURES, TESTING, LIMITATIONS, and ARCHITECTURE.
- Live checks in branded Google Chrome 159 (headed, unpacked `dist/`): a real two-part pre-roll ad played without the extension and did not start with the extension; no ad-showing samples, overlays, or Skip buttons appeared with the extension, and playback rate stayed 1. YouTube may react to the `isInlinePlaybackNoAd` request flag with fake buffering or invalid stream URLs (bogus `expire` values, HTTP 403); the player usually falls back to a valid URL in a few seconds, but playback can stall or show "Something went wrong" until reload.
- Verified in Playwright Chromium 161: `npm run test:all` passes (typecheck, 48 unit tests, build, E2E matrix including synthetic YouTube ad and packaged `youtube-page.js` checks).

## 1.4.0

Advanced privacy fixes, optional tracking-parameter cleaning, popup scriptlet protection, and a GitHub Update Manager. Bundled rules increased from 400 to 410.

- Added third-party EFF Cover Your Tracks simulator hosts (`trackersimulator.org`, `eviltracker.net`, `do-not-tracker.org`) to privacy rules. An actual EFF run now reports tracking ads blocked and invisible trackers blocked.
- Added narrow error-monitoring and ad-creative rules for AdBlock Tester gaps: `js.sentry-cdn.com`, `d2wy8f7a9ursnm.cloudfront.net`, and the path `/banners/pr_advertising_ads_banner.` for image, object, and other requests. Measured AdBlock Tester score improved from 70/100 to 87/100; obsolete Flash file loading still fails.
- Added optional tracking query-parameter cleaning (off by default). It uses 62 declarativeNetRequest redirect rules built from a reviewed allowlist of 31 tracking parameters, keeps unrelated parameters and URL fragments, and honors global and per-site opt-outs. It requires optional HTTP and HTTPS host access because redirect rules need host permission. Login, checkout, search, signed URL, and affiliate parameters are not in the allowlist.
- Added a MAIN-world popup guard scriptlet for five ad-monetized shorteners (`exe.io`, `shrinkme.io`, `shrinkearn.com`, `shorturl.at`, `clk.sh`). It wraps `window.open` only, blocks known ad hosts and unactivated cross-site popups, and preserves user-clicked links, same-site links, `about:blank`, non-HTTP(S) URLs, and OAuth/login/payment allowlisted hosts. It has a global opt-out and a per-site opt-out and never patches timers.
- Added the GitHub Update Manager. It reads official GitHub Releases metadata, compares semantic versions, supports stable and development channels, filters drafts and malformed releases, validates HTTPS official URLs, caches with ETag, checks at startup and every 24 hours, handles offline and rate-limit errors, and shows a red `!` badge plus a popup notice with release notes and Update, What's New, and Later actions. Managed installs request a Chrome update check; unpacked installs open the official release asset and explain the manual update. It never claims a completed update or self-updates.
- Added per-site `scriptlets` and `queryCleaning` exceptions, settings, options UI, and English and Italian locale strings.
- Added unit tests for update version/security/fetch logic, query-cleaning rules and exceptions, and popup guard decisions. Added an E2E regression matrix covering scriptlet registration and runtime guard behavior, query cleaning on redirects, searches, login, affiliate, signed URLs, fragments, exceptions, and live Update Manager behavior.
- Updated README, FEATURES, TESTING, LIMITATIONS, ARCHITECTURE, options documentation, and privacy documentation.
- Strengthened YouTube protection without changing version 1.4.0: added four YouTube ad rules (`/api/stats/delayplay`, `youtubei.googleapis.com/youtubei/v1/player/ad_break`, `googletagservices.com`, and `2mdn.net`), more ad-slot and player-overlay selectors, skip/overlay close-button retries, and mute-and-speed handling for ads while they play. Normal video playback rate and mute state are restored when the ad ends. DinoBlock still never seeks inside a video, reloads the player, or blocks googlevideo.com streams.
- Verified in Playwright Chromium 161: EFF default blocks tracking ads and invisible trackers, measured fingerprint baseline 16.67 bits (nearly unique) vs optional fingerprinting plus GPC 18.26 bits (unique); AdBlock Tester 87/100; synthetic YouTube ad test passes; `npm run test:all` passes.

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
